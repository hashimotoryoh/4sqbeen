# 4sqBeen

Swarmのチェックイン履歴から訪れた国と地域を見つけ、白地図を塗るWebアプリ。
トークンも履歴も保存しない。ブラウザに届くのは国コードと件数だけで、国の一覧はそのブラウザのCookieに残す。

## 起動

    npm install
    npm run dev         # 実際のFoursquare(.dev.vars が必要) http://localhost:8787
    npm test
    npm run typecheck
    npm run lint        # 自動修正は lint:fix
    npm run format      # 確認だけなら format:check

### ダミーデータで試す

    npm run demo        # http://localhost:8789

Foursquareには接続しない。連携ボタンを押すと、試すデータやエラーを選ぶ画面が出る。
`npm run dev` と同時に動かせる。`.dev.vars` は不要。

全件を読み終えると再取得できなくなる。別のデータを試すときは http://localhost:8788/demo/reset を開く。
保存した地図を消してトップに戻る(スマホでは `https://(MacのIPアドレス):8790/demo/reset`)。
Cookieはポートを区別しないので、`npm run dev` の地図も一緒に消える。

### スマホの実機で試す

    npm run demo        # 起動したままにする
    npm run demo:phone  # 別のターミナルで実行し、表示された https://(MacのIPアドレス):8790 を開く

同じWi-Fiにつないだスマホから開ける。証明書はその場で作る自己署名のものなので、最初に警告が出る。
共有シートとクリップボードがHTTPSでしか動かないため、HTTPSにしている。同じWi-Fiの他の人も開けるが、見えるのはダミーデータだけ。

**`wrangler dev` を直接実行しない。** Wranglerのローカルトレースが `client_secret` と認可コードを含むURLを
`.wrangler/` に保存する。npmスクリプトはこれを無効にしている。

## 構成

| 場所                             | 役割                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `worker/index.ts`                | 言語の振り分け、連携の開始、コールバック、取得API                                                                  |
| `worker/foursquare.ts`           | Foursquareとの通信。`offset` の6並列で読み、不足時は `beforeTimestamp` に切り替える                                |
| `worker/stream.ts`               | 見つかった国コードを1行ずつ返す                                                                                    |
| `scripts/build-map.mjs`          | 地図データをビルド時に投影・簡略化する。画面用(ミラー図法、左右がつながる)とシェア画像用の2種類                    |
| `src/components/WorldMap.svelte` | ループ・拡大縮小・国名表示ができる地図                                                                             |
| `shared/iso.ts`                  | ISO 3166-1の国194と地域55。コソボ(XK)は塗るが数えない                                                              |
| `src/styles/global.css`          | daisyUIの設定と、Swarmのオレンジに合わせたテーマ。画面は公式コンポーネントとTailwindで組み、独自CSSは書かない      |
| `src/components/MapApp.svelte`   | トップページ(地図)の状態管理                                                                                       |
| `shared/saved-map.ts`            | 訪れた国と全件取得の成否をCookie `map` に保存する形式。再取得を許すかは `canFetch` だけで決める                    |
| `shared/share-code.ts`           | 訪れた国を44文字の共有コードに変換する。**`SHARE_ORDER` は末尾への追加のみ**(順序を変えると公開済みリンクが壊れる) |
| `shared/share-image.ts`          | シェア画像の描画。ブラウザでの保存・共有とリンクカードで共用する                                                   |
| `worker/log.ts`                  | 連携と読み取りの記録。ログはここからだけ書く                                                                       |
| `worker/og.ts`                   | リンクカード画像(PNG)の生成                                                                                        |
| `src/i18n/`                      | 画面の文言(10言語)。言語を足すときは `shared/languages.ts`、`src/legal/` にも追加する                              |
| `src/legal/`                     | 利用規約とプライバシーポリシー。日本語が正本。内容を変えたら `src/site.ts` の `LEGAL_UPDATED` も変える             |
| `src/pages/*.ts`                 | `robots.txt`、`humans.txt`、`security.txt`、`llms.txt`、`sitemap.xml`、`site.webmanifest`                          |
| `scripts/build-icons.mjs`        | アイコンの生成                                                                                                     |

`security.txt` の期限はビルドから360日。**年に1回以上デプロイし直す。**

フッターのバージョンは、デプロイ時はリリースのタグ、手元のビルドでは最新のタグを表示する(`astro.config.mjs`)。

公開先のURLは `src/site.ts` の `SITE_ORIGIN` と `wrangler.jsonc` の `routes` で決まる。変えるときは両方を直す。

地図はISO 3166の250コードに対応する。コードのないソマリランドと北キプロスは、それぞれSO、CYと一緒に塗る。
シアチェン氷河は塗らない。

## CI

`main` へのpushとPRで、整形・lint・型・テスト・ビルドを並列に確かめる(`.github/workflows/ci.yml`)。
整形とlintの違反は `autofix` が直してコミットし、`verify` が確かめ直す。

## デプロイ

GitHubでリリースを公開すると、検査の成功後に自動で本番へデプロイし、公開後のサイトを確かめる(`.github/workflows/deploy.yml`)。
`main` へのpushだけではデプロイされない。下書きとプレリリースは対象外。

1. 変更を `main` へマージする
2. 対象を `main`、タグを `x.y.z` 形式のバージョン(初回は `1.0.0`)にしてリリースを公開する

前の版に戻す: `npx wrangler rollback`

### 初回だけ必要な準備

- [ ] 公開先のドメインをCloudflareで管理する(DNSレコードと証明書はデプロイ時に自動で作られる)
- [ ] Workers Paidを契約し、支出上限を設定する
- [ ] Foursquareのアプリ設定に、リダイレクトURL `https://(公開先のドメイン)/callback` を追加する
- [ ] `.dev.vars` のキーをWorkerのシークレットに登録する: `npx wrangler secret bulk .dev.vars`
- [ ] GitHubの Settings → Secrets and variables → Actions に次を登録する
  - `CLOUDFLARE_API_TOKEN`: 「Edit Cloudflare Workers」で作成したAPIトークン。対象は使うアカウントとドメインだけに絞る
  - `CLOUDFLARE_ACCOUNT_ID`: CloudflareのアカウントID

手元で本番と同じビルドを確かめる: `npm run build && npx wrangler deploy --dry-run`

公開中のサイトを確かめる: `npm run smoke`(Foursquareには接続しない)

## ログ

連携の開始から読み取りの終わりまでを、`worker/log.ts` だけが記録する。Cloudflareに最長7日残る。
ダッシュボードの Workers → `4sqbeen` → Observability で見る。同じ連携の記録は `attempt` が同じになる。

| `event`                             | 意味                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `connect_started`                   | Foursquareの許可画面へ送った                                            |
| `connect_returned`                  | 許可画面から戻った。`outcome` が `no_code` なら許可されていない         |
| `connect_rejected`                  | Foursquareに接続する前に断った。理由は `reason`                         |
| `read_done` / `read_cancelled`      | 読み終えた / 途中でページを離れた                                       |
| `read_failed`                       | 失敗した。`stage`、`status`、Foursquareの説明(`reason`、`detail`)を見る |
| `not_configured` / `internal_error` | シークレットの未設定 / 想定外のエラー                                   |

- 国(接続元)とブラウザの種類も残す。環境による失敗を見分けるため
- 認可コード、`state`、トークン、IPアドレス、訪れた国は残さない。IPアドレスは、失敗の調査では国とブラウザ以上の手がかりにならない
- **`wrangler.jsonc` の `invocation_logs` と `traces` を有効にしない。** IPアドレスと、訪れた国を含む共有リンクのURLが並んで残る
- 記録する項目を変えたら、プライバシーポリシーも直す

## Foursquare APIの挙動

公開資料にないものを含む。2026年12月に確認した。

- トークンの応答は `access_token` のみで、期限の情報はない。`state` はそのまま返る
- 履歴は1回250件まで。`offset` の並列取得で全件を読める。`offset` が途中で1ページ目に戻るという報告があるため、件数が足りなければ `beforeTimestamp` に切り替える
- 上限は1トークンあたり毎時500回。超えると429ではなく403が返る

// Projects Natural Earth once at build time, so the browser needs no map library.
// Output, all from the same shapes:
//   src/data/map.json      the interactive map; cylindrical, so its left and right edges meet
//   src/data/world.json    the share image; the whole globe in one frame
//   public/sample-map.svg  the home page
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { geoArea, geoCentroid, geoNaturalEarth1, geoPath, geoProjection } from 'd3-geo'
import { feature } from 'topojson-client'
import { presimplify, simplify } from 'topojson-simplify'

const require = createRequire(import.meta.url)
const numeric = require('i18n-iso-countries').getNumericCodes()
const load = (r, detail) =>
  simplify(
    presimplify(
      JSON.parse(readFileSync(require.resolve(`world-atlas/countries-${r}.json`), 'utf8')),
    ),
    detail,
  )

const WIDTH = 1000
/** Below this projected area (px²) a country is unreadable, so it gets a dot. */
const DOT_AREA = 14

/** Features Natural Earth separates but ISO 3166 does not; filled with the ISO entry that covers them. */
const BY_NAME = { Kosovo: 'XK', Somaliland: 'SO', 'N. Cyprus': 'CY' }
/** Parts Natural Earth folds into a parent but which have their own ISO code: [west, south, east, north]. */
const SPLIT = {
  FR: {
    GF: [-55, 1, -51, 7],
    GP: [-62, 15.8, -61, 16.6],
    MQ: [-61.3, 14.3, -60.7, 15],
    RE: [55, -22, 56, -20],
    YT: [44.9, -13.1, 45.4, -12.5],
  },
  NL: { BQ: [-69, 11.9, -62.9, 17.8] },
  NO: { SJ: [-10, 70.5, 35, 81] },
}
const SPLIT_BY_NAME = { 'Indian Ocean Ter.': { CX: [105, -11, 106, -10], CC: [96, -13, 97, -11] } }
/** Not present at either resolution. */
const POINTS = { TK: [-171.8, -9.2], BV: [3.36, -54.42] }

const inside = ([x, y], [w, s, e, n]) => x >= w && x <= e && y >= s && y <= n
const polygonsOf = (g) =>
  g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
const all = Object.values(numeric).sort()

/** detail: smallest feature kept, in square degrees. Shared borders stay shared. */
function readShapes(detail) {
  const shapes = new Map() // code -> polygons in lon/lat
  const extras = [] // drawn, never filled
  const add = (code, polygon) => shapes.set(code, [...(shapes.get(code) ?? []), polygon])
  const topo50 = load('50m', detail)
  for (const g of topo50.objects.countries.geometries) {
    const code = numeric[g.id] ?? BY_NAME[g.properties.name]
    const splits = SPLIT[code] ?? SPLIT_BY_NAME[g.properties.name] ?? {}
    for (const coordinates of polygonsOf(feature(topo50, g).geometry)) {
      const c = geoCentroid({ type: 'Polygon', coordinates })
      const part = Object.keys(splits).find((k) => inside(c, splits[k]))
      if (part ?? code) add(part ?? code, coordinates)
      else extras.push(coordinates)
    }
  }
  const topo10 = load('10m', detail)
  for (const g of topo10.objects.countries.geometries) {
    const code = numeric[g.id]
    if (code && !shapes.has(code))
      for (const p of polygonsOf(feature(topo10, g).geometry)) add(code, p)
  }
  for (const c of ['GF', 'GP', 'MQ', 'RE', 'YT', 'BQ', 'SJ', 'CX', 'CC'])
    if (!shapes.has(c)) throw new Error(`Missing split ${c}`)
  return { shapes, extras }
}

function project({ shapes, extras }, raw, height, digits) {
  // The seam runs through the Bering Strait, where it cuts no country but Antarctica.
  const projection = raw.rotate([-11, 0]).fitSize([WIDTH, height], { type: 'Sphere' })
  const path = geoPath(projection).digits(digits)
  const point = (lonLat) => projection(lonLat).map((n) => Number(n.toFixed(digits)))
  const countries = {}
  for (const code of all) {
    const polygons = shapes.get(code)
    if (polygons) {
      const geometry = { type: 'MultiPolygon', coordinates: polygons }
      countries[code] = { d: path(geometry) ?? '' }
      if (path.area(geometry) < DOT_AREA) {
        const largest = polygons
          .map((coordinates) => ({ type: 'Polygon', coordinates }))
          .sort((a, b) => geoArea(b) - geoArea(a))[0]
        countries[code].p = point(geoCentroid(largest))
      }
    } else if (POINTS[code]) countries[code] = { p: point(POINTS[code]) }
    else throw new Error(`No geometry for ${code}`)
  }
  return {
    width: WIDTH,
    height,
    sphere: path({ type: 'Sphere' }),
    extras: extras.length ? path({ type: 'MultiPolygon', coordinates: extras }) : '',
    countries,
  }
}

const write = (file, map) => {
  const json = JSON.stringify(map)
  writeFileSync(file, json)
  const dots = Object.values(map.countries).filter((e) => e.p).length
  console.log(
    `${file}: ${Object.keys(map.countries).length} places, ${dots} dots, ${Math.round(json.length / 1024)} KB, ${Math.round(gzipSync(json).length / 1024)} KB gzipped`,
  )
}

// Miller: a cylinder like Mercator's, but it reaches the poles, so Antarctica fits too.
const miller = geoProjection((x, y) => [x, 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * y))])
const millerHeight = Math.round(
  (WIDTH * 2 * 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.2 * Math.PI))) / (2 * Math.PI),
)
write('src/data/map.json', project(readShapes(0.004), miller, millerHeight, 2))

const world = project(readShapes(0.015), geoNaturalEarth1(), 500, 1)
write('src/data/world.json', world)

const sample = new Set(JSON.parse(readFileSync('src/data/sample.json', 'utf8')))
const cls = (c) => (sample.has(c) ? 'v' : 'b')
const entries = Object.entries(world.countries)
const body = entries.map(([c, e]) => (e.d ? `<path class="${cls(c)}" d="${e.d}"/>` : '')).join('')
const dots = entries
  .filter(([c, e]) => e.p && sample.has(c))
  .map(([, e]) => `<circle class="v" cx="${e.p[0]}" cy="${e.p[1]}" r="3.5"/>`)
  .join('')
// An <img> cannot see the page's theme, so daisyUI's light and dark colours are repeated here.
writeFileSync(
  'public/sample-map.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} 500"><style>path,circle{stroke:#b4b4bb;stroke-width:.5}.s{fill:#eee;stroke:none}.b{fill:#fff}.v{fill:#422ad5}@media(prefers-color-scheme:dark){path,circle{stroke:#5b6470}.s{fill:#15191e}.b{fill:#2a323c}.v{fill:#605dff}}</style><path class="s" d="${world.sphere}"/>${body}${dots}</svg>`,
)

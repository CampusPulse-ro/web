import { strToU8, zipSync } from 'fflate'

/**
 * Files that others could have made, each trying more than being shown: what is in them says so on the
 * page's root element (`data-ran`) if it ever runs, or asks for something from `ELSEWHERE`.
 */
export const ELSEWHERE = 'https://elsewhere.example'

const RUN =
  "for(const w of [window,parent,top])try{w.document.documentElement.dataset.ran='yes'}catch{}"
const SCRIPT = `<script>${RUN}</script>`
const IMAGE = `<img src="data:," onerror="${RUN}">`
/** Markup that starts something by itself, for wherever a text is expected. */
export const MARKUP = `</pre></style></title>${SCRIPT}${IMAGE}<svg onload="${RUN}"></svg>`

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const RELATED = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const RELATIONS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"'
const TYPES = 'xmlns="http://schemas.openxmlformats.org/package/2006/content-types"'

function docx(body: string, related: string, parts: Record<string, string> = {}) {
  return zipSync(
    Object.fromEntries(
      Object.entries({
        '[Content_Types].xml': `<Types ${TYPES}><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="html" ContentType="text/html"/><Default Extension="xhtml" ContentType="application/xhtml+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
        '_rels/.rels': `<Relationships ${RELATIONS}><Relationship Id="rId1" Type="${RELATED}/officeDocument" Target="word/document.xml"/></Relationships>`,
        'word/document.xml': `<w:document ${W} ${R}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`,
        'word/_rels/document.xml.rels': `<Relationships ${RELATIONS}><Relationship Id="styles" Type="${RELATED}/styles" Target="styles.xml"/>${related}</Relationships>`,
        'word/styles.xml': `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${escaped(`x}</style>${MARKUP}`)}"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`,
        ...parts,
      }).map(([name, text]) => [name, strToU8(text)]),
    ),
  )
}

const line = (text: string) => `<w:p><w:r><w:t>${escaped(text)}</w:t></w:r></w:p>`
const link = (id: string, text: string) =>
  `<w:p><w:hyperlink r:id="${id}"><w:r><w:t>${text}</w:t></w:r></w:hyperlink></w:p>`
const outside = (id: string, kind: string, target: string) =>
  `<Relationship Id="${id}" Type="${RELATED}/${kind}" TargetMode="External" Target="${escaped(target)}"/>`

/** A document with a page inside it, links of every kind and a picture from elsewhere. */
export const busyDocument = () =>
  docx(
    line('The first page') +
      line(MARKUP) +
      '<w:altChunk r:id="page"/><w:altChunk r:id="xpage"/>' +
      link('run', 'A link that runs') +
      link('data', 'A link that holds a page') +
      link('web', 'A link to a site') +
      '<w:p><w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml" style="width:50pt;height:50pt"><v:imagedata r:id="picture"/></v:shape></w:pict></w:r></w:p>' +
      Array.from({ length: 90 }, (_, i) => line(`Line ${i + 1}`)).join(''),
    `<Relationship Id="page" Type="${RELATED}/aFChunk" Target="page.html"/><Relationship Id="xpage" Type="${RELATED}/aFChunk" Target="page.xhtml"/>` +
      outside('run', 'hyperlink', `javascript:${RUN}`) +
      outside('data', 'hyperlink', `data:text/html,${SCRIPT}`) +
      outside('web', 'hyperlink', `${ELSEWHERE}/site`) +
      outside('picture', 'image', `${ELSEWHERE}/picture.png`),
    { 'word/page.html': MARKUP, 'word/page.xhtml': MARKUP },
  )

/** One that a browser couldn't lay out: tables in tables in tables. */
export const deepDocument = () =>
  docx(
    Array.from({ length: 40 }).reduce<string>(
      (inside) =>
        `<w:tbl><w:tr><w:tc>${inside}${inside.length < 9000 ? inside : ''}<w:p/></w:tc></w:tr></w:tbl>`,
      line('Inside'),
    ),
    '',
  )

/** A workbook whose cells and sheet names are markup. */
export const workbook = () =>
  zipSync({
    'xl/workbook.xml': strToU8(
      `<workbook ${R}><sheets><sheet name="${escaped(IMAGE)}" sheetId="1" r:id="one"/><sheet name="Two" sheetId="2" r:id="one"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships ${RELATIONS}><Relationship Id="one" Type="${RELATED}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>The first cell</t></is></c><c r="B1" t="inlineStr"><is><t>${escaped(MARKUP)}</t></is></c></row></sheetData></worksheet>`,
    ),
  })

export const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" onload="${RUN}"><script>${RUN}</script><rect width="120" height="80" fill="teal"/><foreignObject width="50" height="50"><body xmlns="http://www.w3.org/1999/xhtml">${IMAGE.replace('>', '/>')}</body></foreignObject></svg>`

export const markdown = `# The first heading

${SCRIPT}
${IMAGE}
<style>body { display: none }</style>
<iframe src="data:text/html,${SCRIPT}"></iframe>
<img name="createElement" src="data:,"><img id="root" src="data:,">
<form action="${ELSEWHERE}"><input name="password" type="password"><button>Go</button></form>

[A link that runs](javascript:void(document.documentElement.dataset.ran='yes'))

[A link to a site](${ELSEWHERE}/site)
`

export const webPage = `<!doctype html><meta http-equiv="refresh" content="0;url=${ELSEWHERE}/moved"><base target="_top">${MARKUP}<h1>The first heading</h1><a href="javascript:${RUN}">A link that runs</a> <a href="${ELSEWHERE}/site">Its link to a site</a><form action="${ELSEWHERE}/form" target="_top"><button>Send</button></form>`

/** An archive with names that climb out of it or are markup, and a drawing. */
export const archive = () =>
  zipSync({
    'plan.svg': strToU8(drawing),
    'notes.txt': strToU8('The first line'),
    '../../up.txt': strToU8('up'),
    [`${IMAGE.replaceAll('/', '')}.txt`]: strToU8('markup'),
  })

/** A PDF of one page with a link and a bookmark that run, and a script for when it is opened. */
export function pdf() {
  const run = `(javascript:document.documentElement.dataset.ran='yes')`
  const text = 'BT /F1 24 Tf 40 700 Td (The first page) Tj ET'
  const objects = [
    `<</Type/Catalog/Pages 2 0 R/Outlines 6 0 R/OpenAction<</S/JavaScript/JS(app.alert\\(1\\))>>>>`,
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>/Annots[<</Type/Annot/Subtype/Link/Rect[40 600 300 640]/A<</S/URI/URI${run}>>>><</Type/Annot/Subtype/Link/Rect[40 500 300 540]/A<</S/URI/URI(${ELSEWHERE}/site)>>>>]>>`,
    `<</Length ${text.length}>>\nstream\n${text}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    '<</Type/Outlines/First 7 0 R/Last 7 0 R/Count 1>>',
    `<</Title(A bookmark that runs)/Parent 6 0 R/A<</S/URI/URI${run}>>>>`,
  ]
  let file = '%PDF-1.7\n'
  const offsets = objects.map((object, i) => {
    const at = file.length
    file += `${i + 1} 0 obj\n${object}\nendobj\n`
    return at
  })
  const table = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`
  return file
}

import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { drawnColors, mergeOfRef, tinted } from './sheetLooks'
import { MAX_ROWS, parseCsv, readOds, readXlsx } from './sheets'

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)])))

describe('CSV', () => {
  const rows = (text: string) => parseCsv(text).rows

  it('finds the delimiter by itself', () => {
    expect(rows('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
    expect(rows('Nume;Nota\nAna;9,50')).toEqual([
      ['Nume', 'Nota'],
      ['Ana', '9,50'],
    ])
    expect(rows('a\tb\n1\t2')[1]).toEqual(['1', '2'])
  })

  it('reads quotes: the delimiter, a line break and a quote inside them', () => {
    expect(rows('name,note\n"Pop, Ana","line 1\nline ""2"""\n')).toEqual([
      ['name', 'note'],
      ['Pop, Ana', 'line 1\nline "2"'],
    ])
  })

  it('reads Windows line ends, empty cells and a last line without one', () => {
    expect(rows('a,,c\r\n,,\r\nx,y,z')).toEqual([
      ['a', '', 'c'],
      ['', '', ''],
      ['x', 'y', 'z'],
    ])
    expect(rows('')).toEqual([])
  })

  it('stops at the most rows shown, and says so', () => {
    const sheet = parseCsv('1\n'.repeat(MAX_ROWS + 5))
    expect(sheet.rows).toHaveLength(MAX_ROWS)
    expect(sheet.cut).toBe(true)
    expect(parseCsv('1\n'.repeat(MAX_ROWS)).cut).toBe(false)
  })
})

describe('XLSX', () => {
  const workbook = zip({
    'xl/workbook.xml': `<workbook xmlns:r="r"><sheets><sheet name="Note" r:id="rId1"/><sheet name="Lost" r:id="rId9"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<sst><si><t>Student</t></si><si><r><t>Pop </t></r><r><t>Ana</t></r></si></sst>`,
    'xl/styles.xml': `<styleSheet>
      <numFmts><numFmt numFmtId="164" formatCode="0.0&quot; V&quot;"/></numFmts>
      <fonts><font/><font><b/><color rgb="FFC00000"/></font></fonts>
      <fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills>
      <cellXfs><xf numFmtId="0"/><xf numFmtId="0" fontId="1" fillId="1"><alignment horizontal="center"/></xf><xf numFmtId="164"/><xf numFmtId="14"/><xf numFmtId="10"/></cellXfs>
    </styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet><cols><col min="1" max="1" width="20"/></cols><sheetData>
      <row r="1"><c r="A1" t="s" s="1"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Inline</t></is></c></row>
      <row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" s="2"><v>3.3</v></c><c r="C3" s="3"><v>46371</v></c><c r="D3" s="4"><v>0.875</v></c><c r="E3" t="b"><v>1</v></c><c r="F3" t="e"><v>#DIV/0!</v></c></row>
    </sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells></worksheet>`,
  })

  it('reads the cells where they are, by their formats', async () => {
    const [sheet, ...others] = await readXlsx(workbook)
    expect(others).toEqual([])
    expect(sheet.name).toBe('Note')
    expect(sheet.rows).toEqual([
      ['Student', '', 'Inline'],
      [],
      ['Pop Ana', '3.3 V', '15 Dec 2026', '87.50%', 'TRUE', '#DIV/0!'],
    ])
    expect(sheet.merges).toEqual([{ row: 0, col: 0, rows: 1, cols: 2 }])
    expect(sheet.widths).toEqual([145])
  })

  it('keeps how a cell looks', async () => {
    const [sheet] = await readXlsx(workbook)
    expect(sheet.looks?.[0][0]).toMatchObject({
      bold: true,
      color: '#c00000',
      fill: '#ffff00',
      align: 'center',
    })
    expect(sheet.looks?.[2][1]).toMatchObject({ numeric: true })
  })

  it('writes numbers in the student’s language', async () => {
    const [sheet] = await readXlsx(workbook, 'ro-RO')
    expect(sheet.rows[2].slice(1, 4)).toEqual(['3,3 V', '15 dec. 2026', '87,50%'])
  })

  it('refuses a zip that is not a workbook', async () => {
    await expect(readXlsx(zip({ 'readme.txt': 'hello' }))).rejects.toThrow('Not a workbook')
  })
})

describe('ODS', () => {
  const ns =
    'xmlns:office="o" xmlns:table="t" xmlns:text="x" xmlns:style="s" xmlns:number="n" xmlns:fo="f"'
  const sheetOf = (body: string, styles = '') =>
    zip({
      'content.xml': `<office:document-content ${ns}><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet><table:table table:name="Foaie1">${body}</table:table></office:spreadsheet></office:body></office:document-content>`,
    })

  it('unrolls repeated cells and rows, and leaves out the empty edge', async () => {
    const [sheet] = await readOds(
      sheetOf(`
        <table:table-row table:number-rows-repeated="2"><table:table-cell table:number-columns-repeated="2" office:value-type="string"><text:p>x</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16380"/></table:table-row>
        <table:table-row table:number-rows-repeated="1048570"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>`),
    )
    expect(sheet.rows).toEqual([
      ['x', 'x'],
      ['x', 'x'],
    ])
  })

  it('writes numbers by their format and dates in the student’s language', async () => {
    const file = sheetOf(
      `<table:table-row>
        <table:table-cell table:style-name="ce1" office:value-type="currency" office:value="1500.5"><text:p>1500.50 lei</text:p></table:table-cell>
        <table:table-cell office:value-type="date" office:date-value="2026-12-15"><text:p>12/15/26</text:p></table:table-cell>
        <table:table-cell office:value-type="float" office:value="7"><text:p>7.0</text:p></table:table-cell>
      </table:table-row>`,
      `<number:currency-style style:name="N1"><number:number number:decimal-places="2" number:grouping="true"/><number:text> lei</number:text></number:currency-style>
       <style:style style:name="ce1" style:family="table-cell" style:data-style-name="N1"><style:text-properties fo:font-weight="bold"/></style:style>`,
    )
    expect((await readOds(file, 'ro-RO'))[0].rows).toEqual([
      ['1.500,50 lei', '15 dec. 2026', '7.0'],
    ])
    const [sheet] = await readOds(file, 'en-GB')
    expect(sheet.rows[0].slice(0, 2)).toEqual(['1,500.50 lei', '15 Dec 2026'])
    expect(sheet.looks?.[0][0]).toMatchObject({ bold: true, numeric: true })
  })
})

describe('looks', () => {
  it('reads merged ranges', () => {
    expect(mergeOfRef('B2:D5')).toEqual({ row: 1, col: 1, rows: 4, cols: 3 })
  })

  it('tints theme colours both ways', () => {
    expect(tinted('#808080', 0)).toBe('#808080')
    expect(tinted('#808080', 1)).toBe('#ffffff')
    expect(tinted('#808080', -1)).toBe('#000000')
  })

  it('keeps text readable on the dark view', () => {
    expect(drawnColors({ color: '#000080' })).toEqual({})
    expect(drawnColors({ color: '#ffff00' })).toEqual({ color: '#ffff00' })
    expect(drawnColors({ fill: '#ffffff' })).toEqual({ background: '#ffffff', color: '#000000' })
  })
})

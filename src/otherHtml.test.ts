import { describe, expect, it } from 'vitest'
import { cleanHtml } from './otherHtml'

/** The same HTML on a page, to ask what it became. */
function page(html: string) {
  const root = document.createElement('div')
  root.innerHTML = cleanHtml(html)
  return root
}

describe('HTML that somebody else wrote', () => {
  it('keeps what a teacher writes', () => {
    const html =
      '<h2>Lab 3</h2><p style="color: teal">Read <a href="https://example.org/a">this</a>, then <b>build</b>.</p><table><tbody><tr><td colspan="2">x</td></tr></tbody></table><img src="/me/campus-virtual/files/5f0c0a52-0000-4000-8000-000000000042" alt="Plan" width="300">'
    expect(cleanHtml(html)).toBe(html)
  })

  it('has nothing in it that runs, asks or frames', () => {
    const root = page(
      '<script>x()</script><img src="a" onerror="x()"><svg onload="x()"></svg><iframe src="https://a.example"></iframe><object data="a"></object><embed src="a"><style>body{display:none}</style><form action="https://a.example"><input name="password" type="password"><button>Go</button></form><base href="https://a.example"><meta http-equiv="refresh" content="0"><link rel="stylesheet" href="a"><a href="javascript:x()">y</a><p popover>z</p>',
    )
    expect([...root.querySelectorAll('*')].map((element) => element.localName).sort()).toEqual([
      'a',
      'img',
      'p',
    ])
    expect(root.querySelector('a')?.hasAttribute('href')).toBe(false)
    expect(root.querySelector('img')?.hasAttribute('onerror')).toBe(false)
    expect(root.querySelector('p')?.hasAttribute('popover')).toBe(false)
  })

  it('has no names or classes that our own code goes by', () => {
    const root = page(
      '<img name="createElement" src="a"><img id="main" src="b"><a name="body">x</a><p class="fixed inset-0" data-panel="file:1" tabindex="0" role="dialog">y</p><label for="item-301">z</label><span data-cp-gap="answer"></span>',
    )
    for (const element of root.querySelectorAll('*'))
      for (const name of ['name', 'id', 'for', 'class', 'data-panel', 'tabindex', 'role'])
        expect(element.hasAttribute(name)).toBe(false)
    expect(root.querySelector('[data-cp-gap="answer"]')).not.toBeNull()
  })

  it('has no links hidden in a picture', () => {
    const root = page(
      '<img src="a" usemap="#m"><map name="m"><area shape="rect" coords="0,0,99,99" href="https://a.example"></map>',
    )
    expect(root.querySelector('map, area')).toBeNull()
    expect(root.querySelector('img')?.hasAttribute('usemap')).toBe(false)
  })

  it('shows a task list’s boxes without letting them be changed', () => {
    const root = page('<ul><li><input type="checkbox" checked> Done</li></ul><input value="x">')
    expect(root.querySelectorAll('input')).toHaveLength(1)
    expect(root.querySelector('input')?.disabled).toBe(true)
  })
})

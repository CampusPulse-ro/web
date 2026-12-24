/** The page with its links opening in a new tab: the frame holds only the file itself. */
export const withLinksOutside = (html: string) =>
  html.replace(
    /^(\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<!doctype[^>]*>)?/i,
    '$1<base target="_blank">',
  )

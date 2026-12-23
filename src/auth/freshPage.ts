/** Loads the app anew at `path`, so nothing the page still holds in memory (a receipt, a comment
 * being written) is there for whoever uses it next. */
export function freshPage(path: string) {
  window.location.replace(path)
}

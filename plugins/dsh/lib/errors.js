/**
 * The one error shape the plugin throws across module boundaries.
 *
 * A stable `code` is what the tool layer and the page switch on; the message is
 * for humans. `data` carries the detail a caller can act on (violations, node).
 */
export class HnflowError extends Error {
  /**
   * @param {string} code - stable code.
   * @param {string} message - explanation.
   * @param {Record<string, any>} [data] - extra detail (violations, node, …).
   */
  constructor(code, message, data = {}) {
    super(message)
    this.name = 'HnflowError'
    this.code = code
    this.data = data
  }
}

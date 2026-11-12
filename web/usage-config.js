/* usage-config.js: where Coherence Vault's anonymous usage counts go.
 *
 * Leave `endpoint` empty and nothing is ever sent. To switch counting on, deploy tools/usage-collector/Code.gs as a
 * Google Apps Script web app bound to a lab-owned Google Sheet (tools/usage-collector/README.md) and paste its /exec
 * URL here. What is sent, and what never is, is listed on the site's privacy page (#/privacy) and in web/usage.js.
 */
window.QV_USAGE = {
  endpoint: "https://script.google.com/macros/s/AKfycbzbyy9A9OR8nohhNFTvwlZEQQtEMOLmVWAwXMqX6in0BXazR14rg5HUnEY4udIacg1_mQ/exec",
  owner: "the Fitzpatrick Lab at Dartmouth",
};

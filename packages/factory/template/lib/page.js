// The look of every page, and the only way words get into one. Agents can't change this file.

const SIGNS = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Makes any value safe to put in a page, in text or inside a quoted attribute. */
export const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (sign) => SIGNS[sign]);

/** A whole page. `title` is made safe here. `body` is HTML: escape every value that goes into it. */
export const page = ({ title, body, status = 200 }) => ({
  status,
  type: "text/html; charset=utf-8",
  body: `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<main>
<h1>${escape(title)}</h1>
${body}
</main>
</body>
</html>`,
});

/** Sends the browser to another page of this app, such as after a form. */
export const goTo = (path) => ({ status: 303, location: path, type: "text/plain", body: "" });

export const json = (value, status = 200) => ({
  status,
  type: "application/json; charset=utf-8",
  body: JSON.stringify(value),
});

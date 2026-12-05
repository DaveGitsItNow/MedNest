// Named addresses for sharing the study: /Beta_v01.23 opens the study start page
// and keeps whatever follows it (?c=NAME or ?p=CODE), so every link still counts.
export const NAMED_ADDRESSES = ['Beta_v01.23', 'beta_v01.23'];

export function namedAddressPage(base) {
  const start = `${base}/start`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>MedNest Beta_v01.23</title>
  </head>
  <body style="font-family: system-ui, sans-serif; padding: 24px">
    <p>Opening MedNest Beta_v01.23. <a id="go" href="${start}">Tap here if nothing happens.</a></p>
    <script>
      var u = ${JSON.stringify(start)} + location.search + location.hash;
      document.getElementById('go').href = u;
      location.replace(u);
    </script>
  </body>
</html>
`;
}

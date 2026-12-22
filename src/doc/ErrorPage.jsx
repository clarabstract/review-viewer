// The page served in place of a review that can't be drawn: the server draws
// it, and the browser takes it over (src/client/main.jsx) to reload it once
// the review can be drawn again.
export function ErrorPage({ message }) {
  return (
    <main>
      <h1>The page can’t be rendered</h1>
      <p>Fix the file and save it; this page reloads by itself.</p>
      <pre>{message}</pre>
    </main>
  );
}

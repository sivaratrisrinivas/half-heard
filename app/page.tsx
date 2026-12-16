export default function Home() {
  return (
    <main>
      <h1>Half Heard</h1>
      <p>Say something you would tell your class.</p>
      <button type="button">Record</button>

      <h2>Saved example</h2>
      <p>
        &ldquo;Could you grab the scissors from the drawer and cut along the
        dotted line?&rdquo;
      </p>
      <p>Original</p>
      <audio controls src="/saved-example/a-sentence-original.mp3" />
      <p>Beginner (muffled)</p>
      <audio controls src="/saved-example/a-sentence-beginner.mp3" />
    </main>
  );
}

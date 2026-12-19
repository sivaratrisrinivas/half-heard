import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About — Half Heard",
  description: "How Half Heard works, what happens to your recording, and credits.",
};

export default function About() {
  return (
    <div className="app">
      <header className="top">
        <span className="logo" aria-label="Half Heard">
          <span className="logo-half">Half</span>{" "}
          <span className="logo-heard" aria-hidden="true">Heard</span>
        </span>
        <Link className="about-link" href="/">
          Back
        </Link>
      </header>
      <article className="about">
        <h1>About Half Heard</h1>
        <p>
          Half Heard plays your own classroom instruction back with the words a
          beginner may not know muffled, so you can hear where a learner gets
          lost. Then it suggests a simpler version and lets you record that in
          your own voice.
        </p>
        <p>
          I couldn&rsquo;t find a tool that does this for what you say out loud.
          Half Heard is for rehearsing a lesson before class, not for use during
          class.
        </p>

        <h2>This is a simulation</h2>
        <p>
          Real learners differ, and their first language matters. A word list
          can&rsquo;t tell you what any one learner understands. Half Heard
          simulates how a beginner may hear you.
        </p>
        <p>
          Half Heard checks single words against a word list. It can miss
          phrases like &ldquo;go ahead&rdquo;, where each word is easy on its
          own.
        </p>

        <h2>Where the 95% idea comes from</h2>
        <p>
          Hu and Nation (2000) was a study of reading. Van Zeeland and Schmitt
          (2013) was a study of listening using informal stories. Both looked at
          how many unknown words readers or listeners can carry, but neither
          gives a 95% rule for classrooms. Half Heard uses the idea that a few
          unknown words can carry a lot of meaning, not a classroom target.
        </p>

        <h2>What happens to your recording</h2>
        <p>
          Your recording goes to our server and to ElevenLabs (Scribe) to be
          turned into text. Audio lives in server memory for one request only,
          is never written to disk by us, and is never logged. When you ask for a
          simpler sentence, only the text of your sentence goes to Fireworks.
        </p>
        <p>
          To limit use, we keep a scrambled visitor code made from your IP
          address for a short time. The code doesn&rsquo;t show your IP address,
          and it is deleted automatically.
        </p>
        <p>
          Words you mark &ldquo;My class knows this&rdquo; are remembered in
          this browser only (local storage). They are sent to our server when you
          ask for a simpler sentence, so suggestions skip them, and nowhere else.
        </p>

        <h2>Credits</h2>
        <ul>
          <li>
            Word levels: CEFR-J Wordlist Version 1.5, compiled by Yukio Tono,
            Tokyo University of Foreign Studies. Free for research and
            commercial use with citation.
          </li>
          <li>
            English word check: SCOWL (Spell Checker Oriented Word Lists),
            Copyright 2000&ndash;2018 Kevin Atkinson, used under its permissive
            licence.
          </li>
          <li>
            Typefaces: Atkinson Hyperlegible, Braille Institute, and Newsreader,
            Production Type, both used under the SIL Open Font License 1.1.
          </li>
        </ul>
      </article>
      <footer className="foot">
        <p>A simulation. Real learners differ.</p>
        <p>
          <Link href="/">Back to Half Heard</Link>
        </p>
      </footer>
    </div>
  );
}

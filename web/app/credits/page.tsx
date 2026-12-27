import type { Metadata } from "next";
import Link from "next/link";
import credits from "../../lib/photoCredits.json";

export const metadata: Metadata = { title: "Photo credits, Twiggy Genie" };

export default function CreditsPage() {
  return (
    <main className="page">
      <h1>Photo credits</h1>
      <p>The photos show the kind of dish, not the exact plate from each restaurant. All of them are cropped and resized.</p>
      <ul>
        {credits.map((photo) => (
          <li key={photo.dish}>
            {photo.dish}: <a href={photo.page}>{photo.title}</a> by {photo.author},{" "}
            {photo.licenseUrl ? <a href={photo.licenseUrl}>{photo.license}</a> : photo.license}
          </li>
        ))}
      </ul>
      <Link href="/">Back to Genie</Link>
    </main>
  );
}

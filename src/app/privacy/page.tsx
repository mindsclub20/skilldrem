import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { privacyNotice } from "@/lib/privacy-notice";

export const metadata = {
  title: "Privacy notice (draft)",
  description: "Draft privacy notice; provider, retention, and request details require operator verification.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border sticky top-0 bg-background/80 backdrop-blur z-40">
        <div className="mx-auto max-w-3xl h-14 flex items-center px-4">
          <Logo variant="wordmark" />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-12 prose prose-neutral dark:prose-invert">
        <h1>Privacy notice (draft)</h1>
        <p>{privacyNotice.dataUse}</p>
        <p>{privacyNotice.dataSharing}</p>
        <section>
          <h2>Account deletion and data export</h2>
          <p>{privacyNotice.accountControls}</p>
        </section>
        <section>
          <h2>Privacy contact</h2>
          <p>{privacyNotice.contact}</p>
        </section>
        <p role="note">{privacyNotice.status}</p>
        <p>
          <Link href="/">← Home</Link>
        </p>
      </main>
    </div>
  );
}

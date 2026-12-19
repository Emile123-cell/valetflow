export const metadata = { title: "Privacy notice · ValetFlow" };

// DRAFT for the founder and a lawyer to review before launch.
// Items in [square brackets] need the founder's details.
// It describes what the app actually does today; update it if that changes.

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-ground px-4 py-10">
      <article className="mx-auto max-w-2xl rounded-2xl bg-white p-8 text-[15px] leading-relaxed">
        <p className="rounded-[10px] bg-warn-bg px-3 py-2 text-sm font-bold text-warn">
          Draft for review. Not yet in force.
        </p>
        <div className="mt-5 text-3xl font-extrabold tracking-tight text-navy">
          valet<span className="italic text-blue">flow</span>
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">Privacy notice</h1>
        <p className="mt-1 text-sm text-muted">Last updated [date]</p>

        <Section title="Who we are">
          ValetFlow is operated by [legal company name], [registered address], Doha, Qatar. We run the app that
          valet companies use to park and return guests&apos; cars, and that guests use to track and request their car.
        </Section>

        <Section title="What we collect">
          <ul className="list-disc pl-5">
            <li>Your name, email address and phone number, if you create an account in the guest app.</li>
            <li>Trip details: the venue, times, your car&apos;s plate, make, model and colour, key and parking spot numbers, and a photo of the car taken at drop-off.</li>
            <li>What you paid and how (cash or card). Card numbers are handled by the payment provider, not stored by us.</li>
            <li>Messages you send to customer care.</li>
            <li>For valet staff: name, work email, phone and the entrance they work at.</li>
          </ul>
          We don&apos;t collect your location, contacts or other information from your phone.
        </Section>

        <Section title="Why we use it">
          To park and return your car, show you its status, take payment, answer your questions, keep the
          records the law requires, and prevent fraud.
        </Section>

        <Section title="Who sees it">
          <ul className="list-disc pl-5">
            <li>The valet company and its drivers see your car and trip details. They don&apos;t see your name, email or phone; drivers scan your personal QR code instead.</li>
            <li>ValetFlow customer care sees your contact details and trips, to help you.</li>
            <li>Our service providers: database and hosting ([provider]), and the payment provider ([provider]). They only use your data to provide their service to us.</li>
          </ul>
          We don&apos;t sell your data or use it for advertising.
        </Section>

        <Section title="How long we keep it">
          Trip and payment records are kept for [period] to meet accounting and legal requirements. Car photos are
          kept for [period]. If you delete your account, we delete your contact details and keep only the trip and
          payment records we must keep.
        </Section>

        <Section title="Your choices">
          You can ask to see, correct or delete your data at any time by writing to [privacy email]. We reply within
          [number] days. If you&apos;re not satisfied, you can contact the data protection authority in Qatar.
        </Section>

        <Section title="Security">
          Data is sent over encrypted connections (HTTPS), access is limited by role, and every change to money
          records is logged.
        </Section>

        <Section title="Contact">
          [privacy email] · [phone] · [address]
        </Section>
      </article>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-extrabold">{title}</h2>
      <div className="mt-1.5 flex flex-col gap-2 text-[15px]">{children}</div>
    </section>
  );
}

import { Article, Body, Lead, List, MarketingPage, PageTitle, SectionHeading, TextLink, Updated } from "@/components/site/MarketingPage";
import { CONTACT_EMAIL, OPERATOR, formatLegalDate } from "@/lib/legal";
import { SITE_NAME, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("/privacy");

export default function PrivacyPage() {
  return (
    <MarketingPage>
      <Article>
        <PageTitle>Privacy policy</PageTitle>
        <Updated date={formatLegalDate()} />
        <Lead>
          {SITE_NAME} (freeresumebuilder.co.in) is run by {OPERATOR}. A resume is full of personal details, so I’ve
          tried to build this site to need as little of your data as possible, and to be plain about the few places
          where something does leave your device. This page explains exactly what happens to your information.
        </Lead>

        <SectionHeading>The short version</SectionHeading>
        <List
          items={[
            "There are no accounts. I never ask for your name, email, or a password to use the builder.",
            "Your resume draft is saved in your own browser, on your own device. It is not uploaded to a server I run.",
            "The site shows ads from Google AdSense. Google may use cookies to serve and measure those ads.",
            "Ahrefs Web Analytics counts page visits without cookies, so I can see which pages people use. It never receives your resume.",
            "The optional AI features — importing an existing resume, “Make ATS-friendly”, “Suggest points”, and “Enhance with AI” on a cover letter — send text to an AI service to do their job. Nothing is sent unless you use them.",
            "You can use the site’s free AI, or your own AI provider’s API key. With your own key, your text and key go straight from your browser to that provider, not through my server.",
            "I don’t sell personal information, and I have none to sell: I don’t keep copies of resumes.",
          ]}
        />

        <SectionHeading>What is stored in your browser</SectionHeading>
        <Body>
          The builder uses your browser’s local storage — a small storage area that belongs to this site, on your
          device. It holds:
        </Body>
        <List
          items={[
            "Your resume draft, saved when you click Save & Next or Skip, import a file, or download a PDF.",
            "Your light or dark theme choice.",
            "Whether you’ve already dismissed the builder’s quick tour, so it doesn’t keep reappearing.",
            "A short timer if the free AI limit is used up, so the AI buttons can step aside until it resets.",
            "Which AI you chose — free AI or your own key — and, for your own key, the provider and model.",
            "Your own API key, only if you tick “Remember my key on this device”. Otherwise it’s kept in memory and forgotten when you close the tab.",
            "AI-suggested points for job titles you’ve asked about, so they show again without a new request.",
            "The two-letter code of the country you’re visiting from (for example “IN”), used to pre-select your phone dial code and the grading system for your education. It’s looked up once, and you can change both in the builder.",
          ]}
        />
        <Body>
          I can’t see any of this from my side. You can delete it at any time by clicking Start new resume in the
          builder or by clearing this site’s data in your browser settings. Because it lives on one device, a draft
          started on your laptop won’t appear on your phone, and clearing your browser will remove it — download a PDF
          of anything you want to keep.
        </Body>

        <SectionHeading>Resume import and the AI features</SectionHeading>
        <Body>
          When you import a resume, the file is opened and read inside your browser. If the builder can read every
          section on its own, nothing is sent anywhere. Otherwise the plain text taken from it is sent to an AI service
          so it can be sorted into the right sections. If you click “Make ATS-friendly” on your summary, an experience
          entry, or a project, or “Enhance with AI” on a cover letter paragraph, the text of that one item (for example,
          a job’s title, company, and bullet points) is sent so it can be rewritten. “Suggest points” sends only the job
          title and company.
        </Body>
        <Body>
          With the site’s free AI, the text goes to the site’s server, which passes it to{" "}
          <TextLink href="https://groq.com/privacy-policy/">Groq</TextLink>, an AI provider. When Groq’s free
          allowance is used up, the server passes it to{" "}
          <TextLink href="https://legal.mistral.ai/terms/privacy-policy/">Mistral AI</TextLink> instead. The server
          returns the result to your browser and doesn’t write the text anywhere. To avoid asking the AI the same thing
          twice, it keeps a rewrite and its answer in memory for up to 30 minutes, then forgets them; imported resumes
          are never kept. Its error logs record only error codes, not what you sent. Each provider processes the
          request under its own privacy policy.
        </Body>
        <Body>
          If you choose to use your own API key (from OpenAI, Anthropic, Groq, Mistral, or OpenRouter), your browser
          sends the text and your key straight to that provider. Neither reaches my server, and the provider’s own
          privacy policy and charges apply. Treat the key like a password: anyone who has it can spend your credit.
          A key you ask the site to remember is stored in this site’s storage in your browser, where other scripts on
          the page, such as ads, could in principle read it, so leave that off on shared computers and set a spending
          limit with your provider.
        </Body>
        <Body>
          If you’d rather none of your resume text leaves your device, don’t use the AI features — everything else
          works without them, and import has a basic offline reader.
        </Body>

        <SectionHeading>Advertising and cookies</SectionHeading>
        <Body>
          The site is free because it shows ads served by Google AdSense. Some important points about how that works:
        </Body>
        <List
          items={[
            "Third-party vendors, including Google, use cookies to serve ads based on a visitor’s previous visits to this website or other websites.",
            "Google’s use of advertising cookies enables it and its partners to serve ads to you based on your visits to this site and/or other sites on the internet.",
            <>
              You can opt out of personalised advertising in Google’s{" "}
              <TextLink href="https://adssettings.google.com">Ad Settings</TextLink>, or opt out of some third-party
              vendors’ use of cookies for personalised advertising at{" "}
              <TextLink href="https://www.aboutads.info/choices/">aboutads.info</TextLink>.
            </>,
            <>
              Google explains what it does with data from sites that use its services in{" "}
              <TextLink href="https://policies.google.com/technologies/partner-sites">
                How Google uses information from sites or apps that use our services
              </TextLink>
              .
            </>,
          ]}
        />
        <Body>
          If you’re in the European Economic Area, the UK, or a US state with its own privacy law, you’ll see a consent
          message from Google before any advertising cookies are set. The ads never receive the contents of your resume — they only see what any web
          page sees, like your browser type and approximate location.
        </Body>

        <SectionHeading>Visit statistics</SectionHeading>
        <Body>
          The site uses Ahrefs Web Analytics to count visits — which pages are viewed, where visitors arrive from, and
          their browser, device type and approximate country. It doesn’t use cookies and doesn’t identify you, and
          it only sees the page, never what you type into the builder: your resume and cover letter stay in your
          browser.
        </Body>

        <SectionHeading>Hosting and security</SectionHeading>
        <Body>
          The site is hosted on Cloudflare. Like any web host, Cloudflare handles your IP address and basic request
          details (the page requested, the time, your browser type) to deliver pages and protect the site from abuse.
          The site’s free AI also uses your IP address, briefly and in memory only, to limit how many requests one
          visitor can make per minute. When you first open the builder, it asks the site’s server which country your
          request came from. Cloudflare works this out from your IP address; only the country code is sent back to
          your browser, and nothing about it is stored on the server. I can see basic request logs — which page or feature was requested and whether it
          worked — to fix problems. I don’t use them to identify anyone.
        </Body>

        <SectionHeading>Children</SectionHeading>
        <Body>
          This site is meant for people preparing job applications and isn’t directed at children under 13. I don’t
          knowingly collect information from children, and since there are no accounts, there is nothing for a child
          to sign up for.
        </Body>

        <SectionHeading>Your choices and rights</SectionHeading>
        <Body>
          Because your resume stays on your device, you already control it completely: you can edit it, export it as a
          PDF, or delete it. Depending on where you live, you may also have legal rights to ask what data is held about
          you, or to have it corrected or deleted. For data held by Google, Ahrefs or Cloudflare, their own privacy tools apply.
          For anything else, email me and I’ll help as far as I can — in practice I hold almost nothing that could be
          linked to you.
        </Body>

        <SectionHeading>Changes to this policy</SectionHeading>
        <Body>
          If the site changes how it handles data — for example, a new feature that sends information somewhere — I’ll
          update this page before that change goes live and change the date at the top.
        </Body>

        <SectionHeading>Contact</SectionHeading>
        <Body>
          Questions about privacy? Email <TextLink href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</TextLink>. More
          ways to reach me are on the <TextLink href="/contact">contact page</TextLink>, and a plain-English summary of
          how the builder keeps your work private is on the{" "}
          <TextLink href="/private">private resume builder</TextLink> page.
        </Body>
      </Article>
    </MarketingPage>
  );
}

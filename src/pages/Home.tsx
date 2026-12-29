import { Scanner } from "@/components/Scanner";
import { SiteFrame } from "@/components/SiteFrame";

const STEPS = [
  {
    title: "Your browser reads the file",
    text: "It lists every package with its version, no matter how deep it sits inside other packages. The file itself is not uploaded.",
  },
  {
    title: "Names and versions are looked up",
    text: "Your browser sends them straight to the public database OSV.dev. This site never sees them. Internal package names would be part of that request, so remove them first if they are secret.",
  },
  {
    title: "Every fix is checked again",
    text: "A newer version can have problems of its own. The report therefore suggests a version only after looking it up as well.",
  },
];

const LIMITS = [
  "The database knows published vulnerabilities and reported malware. Nobody knows the rest yet.",
  "The report does not know whether your code uses the affected part of a package.",
  "Packages from Git, local folders or web addresses cannot be looked up. The report lists them separately.",
];

export function Home() {
  return (
    <SiteFrame>
      <Scanner
        intro={
          <div>
            <h1 className="text-[2.6rem] leading-[1.04] font-semibold tracking-tight sm:text-6xl lg:text-[4rem]">
              Find the vulnerable packages in your project
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-soft">
              Checks every npm package you have installed for known vulnerabilities, including the ones hidden inside other packages.
              Your file stays in the browser.
            </p>
          </div>
        }
      />

      <section id="how-it-works" className="pt-16 sm:pt-24">
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">What happens during a scan</h2>
        <ol className="mt-10 grid gap-x-10 gap-y-9 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span aria-hidden="true" className="font-display text-xl font-semibold text-mint">{index + 1}</span>
              <h3 className="mt-2 text-xl font-semibold">{step.title}</h3>
              <p className="mt-2.5 leading-relaxed text-soft">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-x-14 gap-y-6 pt-20 sm:pt-28 lg:grid-cols-[1fr_1.6fr]">
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">What a clean result does not mean</h2>
        <ul className="space-y-4 text-lg leading-relaxed text-soft">
          {LIMITS.map((limit) => <li key={limit}>{limit}</li>)}
        </ul>
      </section>

    </SiteFrame>
  );
}

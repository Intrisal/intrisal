import { useState } from "react";
import { organizationLogoUrl } from "@/lib/brandfetch";

// Names identify investors associated with each filing organization.
const identities: Record<string, { domain: string; person?: string }> = {
  "0001067983": { domain: "berkshirehathaway.com", person: "Warren Buffett" },
  "0002026053": { domain: "persq.com", person: "Bill Ackman" },
  "0001649339": { domain: "scionasset.com", person: "Michael Burry" },
  "0001166559": { domain: "gatesfoundation.org", person: "Bill Gates" },
  "0001709323": { domain: "himalayacapital.com", person: "Li Lu" },
  "0000783412": { domain: "dailyjournal.com" },
  "0001040273": { domain: "thirdpoint.com", person: "Daniel Loeb" },
  "0001061768": { domain: "baupost.com", person: "Seth Klarman" },
  "0001647251": { domain: "tcifund.com", person: "Chris Hohn" },
  "0001656456": { domain: "appaloosa.com", person: "David Tepper" },
  "0000921669": { domain: "iep.com", person: "Carl Icahn" },
  "0001167483": { domain: "tigerglobal.com", person: "Chase Coleman" },
  "0001569205": { domain: "fundsmith.co.uk", person: "Terry Smith" },
  "0001135730": { domain: "coatue.com", person: "Philippe Laffont" },
  "0001096343": { domain: "markel.com" },
  "0001103804": { domain: "vikingglobal.com", person: "Andreas Halvorsen" },
  "0001029160": { domain: "sorosfundmgmt.com", person: "George Soros" },
  "0001697748": { domain: "ark-invest.com", person: "Cathie Wood" },
  "0001112520": { domain: "akrecapital.com", person: "Chuck Akre" },
  "0001061165": { domain: "lonepinecapital.com", person: "Stephen Mandel" },
  "0001345471": { domain: "trianpartners.com", person: "Nelson Peltz" },
  "0001791786": { domain: "elliottmgmt.com", person: "Paul Singer" },
  "0000915191": { domain: "fairfax.ca", person: "Prem Watsa" },
  "0001350694": { domain: "bridgewater.com", person: "Ray Dalio" },
  "0001088875": { domain: "bailliegifford.com" },
  "0000200217": { domain: "dodgeandcox.com" },
  "0001549575": { domain: "pabraifunds.com", person: "Mohnish Pabrai" },
  "0001747057": { domain: "d1cap.com", person: "Daniel Sundheim" },
  "0001056831": { domain: "fairholmefunds.com", person: "Bruce Berkowitz" },
  "0001720792": { domain: "ruanecunniff.com" },
  "0001358706": { domain: "abramscapital.com", person: "David Abrams" },
  "0001115373": { domain: "semperaugustus.com", person: "Chris Bloomstran" },
  "0001418814": { domain: "valueact.com" },
  "0001517137": { domain: "starboardvalue.com", person: "Jeff Smith" },
  "0001553733": { domain: "bravewarrior.com", person: "Glenn Greenberg" },
  "0001671657": { domain: "dorseyasset.com", person: "Pat Dorsey" },
  "0001263508": { domain: "bakerbros.com", person: "Julian & Felix Baker" },
  "0000905567": { domain: "yacktman.com", person: "Donald Yacktman" },
  "0001138995": { domain: "glenviewcap.com", person: "Larry Robbins" },
  "0001020066": { domain: "sandscapital.com" },
  "0001034524": { domain: "polencapital.com" },
  "0001036325": { domain: "davisfunds.com", person: "Chris Davis" },
  "0001387322": { domain: "whalerockcapital.com", person: "Alex Sacerdote" },
  "0001602189": { domain: "dragoneer.com", person: "Marc Stad" },
  "0001484150": { domain: "lindselltrain.com", person: "Nick Train & Michael Lindsell" },
  "0000732905": { domain: "tweedy.com" },
  "0000807985": { domain: "southeasternasset.com", person: "Mason Hawkins" },
  "0000859804": { domain: "wedgewoodpartners.com", person: "David Rolfe" },
  "0000883965": { domain: "weitzinvestments.com", person: "Wally Weitz" },
  "0000934639": { domain: "maverickcap.com", person: "Lee Ainslie" },
  "0000945631": { domain: "eaglecap.com" },
  "0000948669": { domain: "parnassus.com" },
  "0001389403": { domain: "choufunds.com", person: "Francis Chou" },
  "0001427008": { domain: "smeadcap.com", person: "Bill Smead" },
  "0001484047": { domain: "bloombergsen.com" },
  "0001535472": { domain: "corvexcap.com", person: "Keith Meister" },
  "0001569049": { domain: "lightstreet.com", person: "Glen Kacher" },
  "0001582090": { domain: "sachemhead.com", person: "Scott Ferguson" },
  "0001631664": { domain: "punchcardmanagement.com", person: "Norbert Lou" },
  "0001697868": { domain: "valleyforgecapital.com", person: "Dev Kantesaria" },
  "0001858353": { domain: "altafoxcapital.com", person: "Connor Haley" },
  "0001568621": { domain: "broadrunllc.com" },
};

export function investorName(cik: string) {
  return identities[cik]?.person;
}

export function PortfolioMark({ cik, name, className }: { cik: string; name: string; className: string }) {
  const domain = identities[cik]?.domain;
  const src = domain && organizationLogoUrl(domain);
  const [failed, setFailed] = useState<string>();
  const initials = name.split(/\s+/).slice(0, 2).map(word => word[0]).join("");
  return <span className={className} aria-hidden="true">
    {src && failed !== src
      ? <img key={src} src={src} alt="" loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
          onError={() => setFailed(src)} />
      : initials}
  </span>;
}

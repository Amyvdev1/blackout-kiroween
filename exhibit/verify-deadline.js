"use strict";
/*
 * Independent deadline resolver for the historical Helene exercise.
 * Inputs: simulated day, notice packet, claimed deadline, household county.
 * It never sees the receiver. Excerpts are quoted from the public notices.
 */
const BlackoutVerifyDeadline = (() => {
  const Hash = typeof module !== "undefined" ? require("./verify-hash.js") : BlackoutVerifyHash;
  const SNAPSHOT = "blackout-verify-packet-2025-12-02";
  // The March 7 and March 11 notices list the same counties, in this order.
  const LISTED_COUNTIES = ["Alexander","Alleghany","Ashe","Avery","Buncombe","Burke","Cabarrus","Caldwell","Catawba",
    "Cherokee","Clay","Cleveland","Forsyth","Gaston","Graham","Haywood","Henderson","Iredell","Jackson","Lee","Lincoln",
    "Macon","Madison","McDowell","Mecklenburg","Mitchell","Nash","Polk","Rowan","Rutherford","Stanly","Surry","Swain",
    "Transylvania","Union","Watauga","Wilkes","Yadkin","Yancey"];
  const NOTICES = [
    {id:"nc-ia-0306", program:"individual", issuer:"Office of the Governor of North Carolina", published:"2025-03-06",
      deadline:"2025-03-08", counties:null, replaces:null,
      title:"Governor’s Office · March 6 reminder",
      url:"https://governor.nc.gov/news/press-releases/2025/03/06/governor-stein-issues-reminder-about-upcoming-federal-deadlines-hurricane-helene-support",
      excerpts:["March 8, 2025: FEMA Individual Assistance deadline for disaster survivors affected by Tropical Storm Helene."]},
    {id:"nc-ia-0307", program:"individual", issuer:"North Carolina Department of Public Safety", published:"2025-03-07",
      deadline:"2025-04-07", counties:LISTED_COUNTIES, replaces:"nc-ia-0306",
      title:"NC Department of Public Safety · March 7 extension",
      url:"https://www.ncdps.gov/news/press-releases/2025/03/07/governor-stein-announces-30-day-fema-extension-individual-assistance",
      excerpts:["FEMA granted Governor Josh Stein’s request for a 30-day extension for disaster survivors to apply for FEMA’s individual assistance (IA) program.","The new deadline is April 7, 2025."]},
    {id:"nc-pa-0311", program:"public", issuer:"North Carolina Department of Public Safety", published:"2025-03-11",
      deadline:"2025-04-07", counties:LISTED_COUNTIES, replaces:null,
      title:"NC Department of Public Safety · March 11 public assistance notice",
      url:"https://www.ncdps.gov/news/press-releases/2025/03/11/governor-stein-announces-30-day-extension-fema-public-assistance-program",
      excerpts:["FEMA granted Governor Stein’s request for an extension for state, tribal, and local governments, as well as some non-profit organizations, to apply for its Public Assistance program.","The new deadline is April 7, 2025."]},
  ];
  const PACKETS = {
    full: {label:"Individual Assistance notices", ids:["nc-ia-0306","nc-ia-0307"]},
    other: {label:"Public Assistance notice only", ids:["nc-pa-0311"]},
    mixed: {label:"Both programs’ notices", ids:["nc-ia-0306","nc-ia-0307","nc-pa-0311"]},
  };
  const OPTIONS = {
    asOf: ["2025-03-06", "2025-03-10", "2025-03-12"],
    claimed: ["2025-03-08", "2025-04-07"],
    packet: Object.keys(PACKETS),
    county: ["Buncombe", "Wake"],
  };

  const displayDate = iso => new Intl.DateTimeFormat("en-US", {month:"long", day:"numeric", timeZone:"UTC"})
    .format(new Date(iso + "T12:00:00Z"));
  const fullDate = iso => displayDate(iso) + ", 2025";
  const packetFingerprint = () => Hash.sha256(Hash.canonical({snapshot:SNAPSHOT, notices:NOTICES}));

  function resolve({asOf, packet, claimed, county}) {
    for (const [key, value] of Object.entries({asOf, packet, claimed, county})) {
      if (!OPTIONS[key].includes(value)) throw new RangeError("Unsupported " + key + ": " + String(value));
    }
    const supplied = NOTICES.filter(n => PACKETS[packet].ids.includes(n.id));
    const available = supplied.filter(n => n.published <= asOf);              // only what existed that day
    const household = available.filter(n => n.program === "individual");
    const otherProgram = available.filter(n => n.program !== "individual");
    const view = (notice, role) => ({id:notice.id, title:notice.title, url:notice.url, issuer:notice.issuer,
      published:notice.published, deadline:notice.deadline, excerpts:notice.excerpts, role});
    const base = {asOf, packet, claimed, county, snapshot:SNAPSHOT, program:"individual"};

    const heads = household.filter(n => !household.some(other => other.replaces === n.id));
    if (heads.length !== 1) {
      const noticeNeeded = "an Individual Assistance notice for Tropical Storm Helene that covers " + county +
        " County and was published on or before " + fullDate(asOf);
      const wrong = otherProgram.length > 0;
      return {...base, status:"none", title:"No applicable notice", current:null, coverage:null, programDate:null,
        reason: heads.length > 1
          ? "These notices do not state which one replaces the other, so precedence cannot be established."
          : wrong
            ? "The supplied notice is for Public Assistance, which serves governments and some non-profit organizations. It also states " +
              fullDate(otherProgram[0].deadline) + ", but it cannot establish a household’s Individual Assistance deadline."
            : "This packet provides no Individual Assistance notice available on " + fullDate(asOf) + ". Public Assistance is a different program.",
        missing: heads.length > 1 ? ["an explicit replacement relationship between the Individual Assistance notices"] : [noticeNeeded],
        sources: [...household.map(n => view(n, "considered")), ...otherProgram.map(n => view(n, "not-applicable"))]};
    }

    const current = heads[0];
    // Coverage must come from the notice in force that day. A notice that names no counties establishes none,
    // and no later notice or county-specific exception may fill the gap.
    const coverage = current.counties === null ? "not-itemized" : current.counties.includes(county) ? "listed" : "unlisted";
    // The program's published date stays visible even when the household's own deadline is unconfirmed.
    const programDate = {date: current.deadline, notice: current.id, title: current.title, issuer: current.issuer, published: current.published};
    const sources = [...household.filter(n => n !== current).map(n => view(n, "superseded")), view(current, "governing"),
      ...otherProgram.map(n => view(n, "not-applicable"))];
    if (coverage !== "listed") {
      const program = "The Individual Assistance notice available on " + displayDate(asOf) + " gives " + fullDate(current.deadline) + " as the program deadline.";
      return {...base, status:"coverage-unverified", title:"Coverage unverified", current:view(current, "governing"), coverage, programDate,
        reason: program + (coverage === "unlisted"
          ? " It lists counties, and " + county + " County is not among them, so this household’s deadline is unconfirmed."
          : " It does not list counties, so it does not establish coverage for " + county + " County and this household’s deadline is unconfirmed."),
        missing: ["a notice available on or before " + fullDate(asOf) + " that lists " + county + " County for Individual Assistance"], sources};
    }
    const stated = "The applicable notice on " + displayDate(asOf) + " set the deadline at " + fullDate(current.deadline) + ".";
    const supported = current.deadline === claimed;
    const earlier = household.some(n => n.deadline === claimed);
    const status = supported ? "supported" : earlier ? "outdated" : "unsupported";
    const title = supported ? "Supported as of " + displayDate(asOf) : earlier ? "Outdated deadline" : "Unsupported date";
    return {...base, status, title, current:view(current, "governing"), coverage, programDate,
      reason: stated + " It lists " + county + " County.", missing:[], sources};
  }

  function countyGuidance(deadline) {
    if (deadline.coverage !== "unlisted") return "";
    return "The " + displayDate(deadline.current.published) + " notice doesn’t list " + deadline.county +
      " County, so it can’t confirm this household’s deadline.";
  }

  return {SNAPSHOT, NOTICES, PACKETS, OPTIONS, LISTED_COUNTIES, displayDate, fullDate, packetFingerprint, resolve, countyGuidance};
})();
if (typeof module !== "undefined") module.exports = BlackoutVerifyDeadline;

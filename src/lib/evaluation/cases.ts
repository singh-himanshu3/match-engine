import type { SearchRequest } from "../retrieval/request.ts";

// Stable seed identifiers. The evaluator rejects a changed active roster.
export const activeRefs = `silt-01 silt-02 lantern-01 lantern-02 loom-01 loom-02 moss-01 moss-02 rivet-01 rivet-02 reed-01 reed-02 fern-01 fern-02 prism-01 ferry-01 ferry-02 echo-01 echo-02 cairn-01 cairn-02 felt-01 felt-02 tidal-01 tidal-02 cobalt-01 cobalt-02 birch-01 birch-02 acre-02`.split(" ");
const remote = "lantern-01 loom-02 rivet-02 fern-02 ferry-02 felt-01 cobalt-01 acre-02";
type Filters = SearchRequest["filters"];
type Preferences = SearchRequest["preferences"];
function judged(id:string, category:string, query:string, best:string, partial:string, reason:string,
  filters:Filters={}, eligible=activeRefs.join(" "), preferences:Preferences={}) {
  const refs=(s:string)=>s.split(" ").filter(Boolean);
  return { id, category, query, reason, filters, preferences, eligible:refs(eligible),
    grades:Object.fromEntries([...refs(partial).map(s=>[s,1]),...refs(best).map(s=>[s,3])]) as Record<string,number> };
}
export const development = [
  judged("audio","exact","Audio DSP Engineer","reed-01","","Only the intercom role designs audio filters."),
  judged("ledger","paraphrase","Prevent duplicate money transfers when customers retry","rivet-01","","Retry-safe payouts and reconciliation."),
  judged("access","paraphrase","Help blind authors navigate an editor without a mouse","lantern-01","echo-02","Screen reader editor is direct. Accessible form errors are adjacent."),
  judged("rust","skill","Rust","loom-01 acre-02","","Both require Rust.",{requiredSkills:["Rust"]},"loom-01 acre-02"),
  judged("grad","graduation","backend","silt-01 birch-02","","Graduate API and timetable backend roles admit 2027.",{graduationYear:2027},"silt-01 moss-02 tidal-02 birch-02"),
  judged("junior","experience","API","silt-01 ferry-01","birch-02","Zero years accepted. API development preferred to feed validation.",{experienceYears:0},"silt-01 moss-02 ferry-01 echo-02 tidal-02 birch-02"),
  judged("dollars","salary","reliability","rivet-02","echo-01","SRE is direct. Index freshness is adjacent. Only explicit USD floors qualify.",{minSalary:140000,currency:"USD"},"rivet-02 echo-01"),
  judged("remote","remote","infrastructure","rivet-02 ferry-02 felt-01","loom-02","Remote SRE, platform and DB reliability are direct. CLI tooling is adjacent.",{workMode:"remote"},remote),
  judged("pune","location","engineer","silt-01 silt-02","","Both seed roles based in Pune.",{location:"Pune"},"silt-01 silt-02"),
  judged("node","exclusion","full stack","cobalt-02","","Only Node role and no Java.",{requiredSkills:["Node.js"],excludedSkills:["Java"]},"cobalt-02"),
  judged("catalog","ambiguous","catalog","echo-01 fern-02","fern-01","Merchant indexing and museum catalog corrections both fit. Collection warehouse is adjacent."),
  judged("platform","personalized","platform engineer","ferry-02","birch-01 fern-01","Platform roles are relevant. Terraform preference favors preview infrastructure.",{},undefined,{preferredSkills:["Terraform"]}),
  judged("moon","zero","backend","", "", "No roles meet this INR floor.",{currency:"INR",minSalary:9000000},""),
  judged("expiry","zero","automation","", "", "Only pytest role is expired.",{requiredSkills:["pytest"]},""),
  judged("radio","paraphrase","Recover a disconnected wireless accessory during setup","reed-02","","Mobile BLE setup handles interrupted transfers."),
  judged("flood","paraphrase","Track inundated land parcels from orbit","moss-01","moss-02","Satellite joins are direct. Flood map UI also fits."),
  judged("sql","skill","data models","fern-01 tidal-02","","Both explicitly use dbt.",{requiredSkills:["dbt"]},"fern-01 tidal-02"),
  judged("phone","exact","Frontend Performance Engineer","cobalt-01","","Title and rendering performance align.")
];
export const heldOut = [
  judged("replay","paraphrase","Reprocess late boat positions without counting a trip twice","tidal-01","silt-01","Ferry event replay is direct. Weather API also handles late telemetry."),
  judged("consensus","paraphrase","Keep replicas consistent when the leader disappears","loom-01","felt-01","Raft partitions directly fit. Replica recovery is adjacent."),
  judged("canada","remote","remote database","felt-01","", "DB reliability explicitly accepts Canadian remote workers.",{country:"CA",workMode:"remote"},"lantern-01 felt-01"),
  judged("react","skill","React","lantern-01 moss-02 echo-02","","Three listings explicitly require React.",{requiredSkills:["React"]},"lantern-01 moss-02 echo-02"),
  judged("intern","graduation","intern","birch-02","","Only backend internship admits 2028.",{graduationYear:2028},"birch-02"),
  judged("staff","salary","reliability","rivet-02","","Only the staff SRE meets the floor.",{currency:"USD",minSalary:170000},"rivet-02"),
  judged("virtual","exact","Simulation Engineer","cairn-02","","Virtual warehouse trace generation."),
  judged("types","personalized","frontend","lantern-01 cobalt-01","moss-02 echo-02","Frontend titles and TypeScript preferred. Graduate web and maps also build UIs.",{},undefined,{preferredRoles:["Frontend"],preferredSkills:["TypeScript"]}),
  judged("remotegrad","zero","graduate","", "", "No remote listing publishes a range covering 2027.",{graduationYear:2027,workMode:"remote"},""),
  judged("warehouse","ambiguous","warehouse","fern-01 cairn-02","","Data warehousing and simulated physical warehouses both fit.")
];
export const cases = [...development.map(c=>({...c,split:"development"})),...heldOut.map(c=>({...c,split:"held-out"}))];


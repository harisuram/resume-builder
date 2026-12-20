/** Ready-made bullet ideas per job family, 100 each. Shown in the suggestions
 * modal when the AI can't answer (offline, quota used up, not configured), so
 * the button always offers something. Placeholders like [X]% are for the user
 * to fill in; nothing here invents a real number. */

export const BULLET_FAMILY_LABELS = {
  software: "software engineering",
  devops: "cloud and DevOps",
  data: "data and analytics",
  ml: "machine learning and AI",
  itSupport: "IT support",
  network: "networks and systems",
  security: "cybersecurity",
  product: "product management",
  project: "project and program management",
  design: "design",
  content: "writing and media",
  marketing: "marketing",
  sales: "sales and business development",
  customer: "customer service",
  hr: "human resources",
  finance: "finance and accounting",
  banking: "banking, investment, and insurance",
  legal: "legal",
  operations: "operations and administration",
  leadership: "leadership",
  nursing: "nursing and patient care",
  clinical: "healthcare",
  pharmacy: "pharmacy",
  science: "science and research",
  engineering: "engineering",
  architecture: "architecture and interior design",
  construction: "construction",
  trades: "skilled trades",
  logistics: "manufacturing and logistics",
  hospitality: "hospitality and food service",
  retail: "retail",
  education: "education and training",
  public: "public service and nonprofit",
  services: "personal services",
  intern: "internships and early career",
  general: "general work",
} as const;

export type BulletFamilyKey = keyof typeof BULLET_FAMILY_LABELS;

/** One file per family, so the modal downloads only the family it shows. */
const LOADERS: Record<BulletFamilyKey, () => Promise<{ default: string[] }>> = {
  software: () => import("./bulletLibrary/software"),
  devops: () => import("./bulletLibrary/devops"),
  data: () => import("./bulletLibrary/data"),
  ml: () => import("./bulletLibrary/ml"),
  itSupport: () => import("./bulletLibrary/itSupport"),
  network: () => import("./bulletLibrary/network"),
  security: () => import("./bulletLibrary/security"),
  product: () => import("./bulletLibrary/product"),
  project: () => import("./bulletLibrary/project"),
  design: () => import("./bulletLibrary/design"),
  content: () => import("./bulletLibrary/content"),
  marketing: () => import("./bulletLibrary/marketing"),
  sales: () => import("./bulletLibrary/sales"),
  customer: () => import("./bulletLibrary/customer"),
  hr: () => import("./bulletLibrary/hr"),
  finance: () => import("./bulletLibrary/finance"),
  banking: () => import("./bulletLibrary/banking"),
  legal: () => import("./bulletLibrary/legal"),
  operations: () => import("./bulletLibrary/operations"),
  leadership: () => import("./bulletLibrary/leadership"),
  nursing: () => import("./bulletLibrary/nursing"),
  clinical: () => import("./bulletLibrary/clinical"),
  pharmacy: () => import("./bulletLibrary/pharmacy"),
  science: () => import("./bulletLibrary/science"),
  engineering: () => import("./bulletLibrary/engineering"),
  architecture: () => import("./bulletLibrary/architecture"),
  construction: () => import("./bulletLibrary/construction"),
  trades: () => import("./bulletLibrary/trades"),
  logistics: () => import("./bulletLibrary/logistics"),
  hospitality: () => import("./bulletLibrary/hospitality"),
  retail: () => import("./bulletLibrary/retail"),
  education: () => import("./bulletLibrary/education"),
  public: () => import("./bulletLibrary/public"),
  services: () => import("./bulletLibrary/services"),
  intern: () => import("./bulletLibrary/intern"),
  general: () => import("./bulletLibrary/general"),
};

export async function loadBulletFamily(key: BulletFamilyKey): Promise<string[]> {
  return (await LOADERS[key]()).default;
}

/** First match wins, so specific titles (Sales Engineer, Security Guard,
 * Interior Designer) sit above the broad words they contain. */
const FAMILY_RULES: [BulletFamilyKey, RegExp][] = [
  ["operations", /data entry|medical (coder|billing|scribe|transcription)/],
  ["banking", /equity research|investment/],
  ["marketing", /market research|marketing/],
  ["education", /school|admissions|academic|instructional|curriculum|personal trainer|fitness|yoga/],
  ["architecture", /interior|cad designer|landscape architect|architectural/],
  ["services", /massage|nail tech|beautician|makeup|hairstyl|barber/],
  ["software", /salesforce|servicenow|sap consultant/],
  ["public", /security (guard|officer)|police|firefight|military|correctional|civil servant|social worker|case manager|volunteer|grant writer|fundrais|outreach|policy analyst|program officer/],
  ["sales", /\bsales\b|account (executive|manager)|business development|telecaller|medical representative/],
  ["ml", /machine learning|\bml|\bai\b|nlp|computer vision|prompt engineer|data scientist|data science/],
  ["security", /secur|cyber|soc analyst|penetration|ethical hacker|grc|ciso|identity and access/],
  ["devops", /devops|cloud|site reliability|platform engineer|release engineer|infrastructure/],
  ["data", /\bdata\b|analytics|business intelligence|business (systems )?analyst|power bi|tableau|statistic|sql|etl|database|quantitative|reporting analyst/],
  ["itSupport", /help desk|desktop support|\bit (support|technician|administrator|analyst)|technical support|support engineer|\bnoc\b/],
  ["network", /network|systems? administrator|linux|telecom|wireless|storage|virtualization|systems engineer|systems analyst/],
  ["product", /product (manager|owner|analyst)|head of product|director of product|vice president of product|scrum|agile coach|product management/],
  ["design", /designer|^design$|\bux\b|\bui\b|illustrat|animat|art director|3d artist|creative director/],
  ["software", /software|developer|engineer in test|frontend|backend|full stack|\bweb\b|mobile|\bios\b|android|\bqa\b|game|firmware|embedded|solutions? (architect|engineer)|technical lead|integration engineer|automation engineer|implementation|blockchain|ar\/vr|\bunity\b|\bcto\b|\bcio\b|director of engineering|vice president of engineering|engineering manager|\bit (consultant|manager|director|project)|hardware engineer/],
  ["pharmacy", /pharmac(ist|y)/],
  ["science", /scien|chemist|research|\blab\b|laborator|microbiolog|biolog|biotech|biostat|clinical (research|data)|regulatory|pharmacovigilance|drug safety|quality (assurance|control)|medical (writer|science)|validation|geolog|physicist|agronom|food technolog|\bphd\b|postdoc/],
  ["nursing", /nurs|caregiver|\baide\b|midwife|paramedic|emergency medical/],
  ["clinical", /physician|doctor|surgeon|dentist|dental|therap|ologist|pediatric|psychiatr|optometr|orthodont|dietit|nutrition|veterin|sonograph|phlebotom|radiolog|medical (assistant|officer|laboratory)|general practitioner|speech|counselor|epidemiolog|technologist|healthcare|hospital/],
  ["legal", /legal|lawyer|attorney|advocate|paralegal|judge|law clerk|counsel/],
  ["banking", /bank|loan|credit|underwrit|insurance|wealth|\bkyc\b|\baml\b|risk|trader|actuary|claims|portfolio|relationship manager/],
  ["finance", /account|financ|audit|\btax\b|bookkeep|\bcfo\b|budget|treasury|billing|collections|company secretary|compliance/],
  ["hr", /\bhr\b|human resources|recruit|talent|payroll|trainer|training|learning and development|compensation/],
  ["content", /writ|editor|journalist|reporter|copy|content|translat|interpret|proofread|video|photograph|producer|film|music|sound|\bactor\b/],
  ["marketing", /\bseo\b|brand|social media|growth|public relations|communications|\bevents?\b|merchandis|community manager/],
  ["customer", /customer|call center|receptionist|front desk|front office/],
  ["architecture", /architect|\bbim\b|drafter|urban planner/],
  ["construction", /construction|\bsite\b|foreman|superintendent|estimator|surveyor|safety|\bhse\b|inspector|contractor|quantity|scheduler|appraiser|real estate|leasing|property/],
  ["engineering", /engineer/],
  ["services", /tailor|nanny|childcare|cleaner|janitor|gardener|landscaper|self-employed|freelanc/],
  ["trades", /electrician|plumb|carpent|weld|mechanic|technician|machinist|hvac|mason|painter|roofer|installer|operator|handyman|locksmith|laborer/],
  ["logistics", /warehouse|logistic|supply chain|production|plant|inventory|driver|courier|dispatch|packer|picker|storekeeper|shipping|fleet|assembly|demand planner|pilot|flight|air traffic|quality (inspector|manager)/],
  ["hospitality", /chef|cook|baker|barista|bartender|server|waiter|waitress|hotel|restaurant|housekeep|concierge|travel|\btour\b|kitchen|dishwasher|event planner|catering/],
  ["retail", /retail|store|cashier|loss prevention|stock/],
  ["education", /teach|tutor|professor|lecturer|principal|instructor|curriculum|librarian|coach|educat|athlete/],
  ["leadership", /\bceo\b|\bcoo\b|\bcmo\b|founder|owner|entrepreneur|president|chief|head of|director|general manager/],
  ["project", /project|program|coordinator/],
  ["operations", /operations|office|administrat|assistant|secretary|clerk|procurement|purchas|buyer|vendor|facilities|contracts|manager/],
  ["intern", /intern|trainee|apprentice|student|campus|graduate/],
];

export function bulletFamilyFor(role: string): BulletFamilyKey {
  const value = role.trim().toLowerCase();
  if (!value) return "general";
  if (/\bintern\b|trainee|apprentice/.test(value) && !/internal/.test(value)) {
    const field = value.replace(/\b(intern|trainee|apprentice)\b/g, "").trim();
    const domain = FAMILY_RULES.find(([key, rule]) => key !== "intern" && rule.test(field));
    return domain ? domain[0] : "intern";
  }
  const match = FAMILY_RULES.find(([, rule]) => rule.test(value));
  return match ? match[0] : "general";
}

/** How many points the modal shows at a time. */
export const SUGGESTIONS_PER_VIEW = 20;

/** Picks `count` points the viewer hasn't seen yet, in random order, and adds
 * them to `seen`. Once fewer than `count` unseen points are left, the rest
 * are shown first and the round starts over, so nothing repeats until every
 * point has been shown once. */
export function pickBullets(
  all: readonly string[],
  seen: Set<string>,
  count: number = SUGGESTIONS_PER_VIEW,
  random: () => number = Math.random,
): string[] {
  const shuffle = (items: string[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };
  const picked = shuffle(all.filter((bullet) => !seen.has(bullet))).slice(0, count);
  if (picked.length < count) {
    seen.clear();
    const chosen = new Set(picked);
    picked.push(...shuffle(all.filter((bullet) => !chosen.has(bullet))).slice(0, count - picked.length));
  }
  for (const bullet of picked) seen.add(bullet);
  return picked;
}

/** The next set of built-in points for a role's job family. */
export async function libraryBulletSuggestions(role: string, seen: Set<string>): Promise<string[]> {
  return pickBullets(await loadBulletFamily(bulletFamilyFor(role)), seen);
}

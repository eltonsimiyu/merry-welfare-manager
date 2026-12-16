const WELFARE_REGISTRATION = 1000;
const WELFARE_MONTHLY = 500;
const MERRY_MINIMUM = 2000;
const LOAN_INTEREST_RATE = 0.2;
const GRACE_DAYS = 10;
const DEFAULT_RESERVE_PERCENT = 25;
const MPESA_SEND_TARIFFS = [
  [1, 100, 0],
  [101, 500, 7],
  [501, 1000, 13],
  [1001, 1500, 23],
  [1501, 2500, 33],
  [2501, 3500, 53],
  [3501, 5000, 57],
  [5001, 7500, 78],
  [7501, 10000, 90],
  [10001, 15000, 100],
  [15001, 20000, 105],
  [20001, 250000, 108]
];
const MERRY_ORDER = [
  "levy",
  "elton",
  "doreen",
  "alice",
  "wycliffe",
  "hosea",
  "marion",
  "jeniffer",
  "hesron",
  "george",
  "abraham",
  "faith"
];
const LOAN_TYPES = {
  standard: { label: "Standard Interest Loan", rate: LOAN_INTEREST_RATE },
  interestFree: { label: "Interest-Free Loan", rate: 0 },
  emergency: { label: "Emergency Loan", rate: LOAN_INTEREST_RATE },
  custom: { label: "Custom Loan", rate: LOAN_INTEREST_RATE }
};
const DEFAULT_MAX_LENDING_PERCENT = 70;
const DEFAULT_MAX_MEMBER_EXPOSURE_PERCENT = 35;
const DEFAULT_MAX_INDIVIDUAL_LOAN = 50000;
const EXIT_REFUND_POLICIES = {
  "no-refund": {
    label: "No refund of welfare contributions",
    detail: "Registration, monthly contributions, and Group interest remain Group funds."
  },
  "contributions-only": {
    label: "Return recorded monthly contributions only",
    detail: "Return monthly welfare contributions only. Registration and all interest remain Group funds; loan debt remains separately recoverable."
  },
  "contributions-after-debt": {
    label: "Set off monthly contributions against loan debt first",
    detail: "Apply recorded monthly contributions to the member's loan debt before any cash return. Registration and all interest remain Group funds."
  },
  "all-welfare-payments": {
    label: "Exceptional return of registration plus monthly contributions",
    detail: "Return the member's recorded registration and monthly welfare payments only by explicit group approval. Loan debt is still settled separately."
  },
  "all-welfare-payments-after-debt": {
    label: "Exceptional set-off of registration plus monthly contributions against loan",
    detail: "Apply the member's recorded registration and monthly welfare payments to the welfare loan before any cash return. This requires explicit group approval."
  },
  "savings-only": {
    label: "Refund separately tracked savings or shares only",
    detail: "Welfare contributions, registration, and interest are not refunded. Any separate savings or shares require their own verified record."
  },
  "surplus-share": {
    label: "Consider an audited non-interest surplus share",
    detail: "Any surplus decision requires an approved audit. It is not a return of loan interest and does not change recorded loan debt."
  },
  "exceptional-review": {
    label: "Exceptional contribution return by approval",
    detail: "A committee may approve a documented contribution return. Registration and interest remain excluded unless the minutes expressly say otherwise."
  }
};
const EXIT_INTEREST_SHARE_POLICIES = {
  none: {
    label: "No interest benefit on exit",
    detail: "No loan-interest amount is included in the member's exit benefit."
  },
  "individual-interest-divided": {
    label: "Member's paid interest divided by welfare members",
    detail: "Use only this member's recorded loan interest paid up to the final contribution month, divided by the recorded welfare-member divisor."
  }
};
const EXIT_INTEREST_CUTOFFS = {
  "final-contribution-month": {
    label: "Interest paid through the final contribution month",
    detail: "Count only this member's loan interest paid on or before the end of the final contribution month."
  },
  "settlement-date": {
    label: "Interest paid through the settlement date",
    detail: "Count this member's loan interest paid up to the selected reporting or settlement date, including payments made after the final contribution month."
  }
};

let state = blankState();
let authStatus = { configured: false, authenticated: false, username: "" };
let stateNeedsMigrationSave = false;
let selectedKpiPeriod = "6";
let contributionYearGridVisible = false;
let constitutionTemplateText = "";
let constitutionEditing = false;
const isPackagedApp = Boolean(window.Capacitor)
  || location.protocol === "file:"
  || location.protocol.startsWith("capacitor")
  || location.protocol.startsWith("app")
  || (location.protocol === "https:" && location.hostname === "localhost" && !location.port);
let useLocalApi = isPackagedApp;
const LOCAL_USER_KEY = "merry-welfare-user";
const LOCAL_RECORDS_KEY = "merry-welfare-records";
const LOCAL_SESSION_KEY = "merry-welfare-session";
const AUTO_BACKUP_INTERVAL_MS = 1000 * 60 * 60 * 24;
const qs = (selector, root = document) => root.querySelector(selector);
const qsa = (selector, root = document) => [...root.querySelectorAll(selector)];

function blankState() {
  return {
    members: [],
    welfare: [],
    loans: [],
    loanPayments: [],
    loanFeePayments: [],
    transactionCosts: [],
    transactionCostPayments: [],
    merryContributions: [],
    merryPayouts: [],
    merryObligations: [],
    settings: {
      reservePercent: DEFAULT_RESERVE_PERCENT,
      maxLendingPercent: DEFAULT_MAX_LENDING_PERCENT,
      maxMemberExposurePercent: DEFAULT_MAX_MEMBER_EXPOSURE_PERCENT,
      maxIndividualLoanAmount: DEFAULT_MAX_INDIVIDUAL_LOAN,
      merryOrder: [...MERRY_ORDER],
      merryCycleStartMonth: "",
      lastBackupAt: "",
      lastAutoBackupAt: "",
      autoBackups: [],
      monthChecklist: {},
      showArchivedMembers: false,
      membersListCollapsed: false,
      memberExitRefundPolicy: "no-refund",
      memberExitNoticeMonths: 0,
      memberExitApproval: "Administrator approval",
      memberExitClause: "",
      memberExitInterestSharePolicy: "none",
      memberExitInterestShareCutoff: "final-contribution-month",
      constitutionText: "",
      constitutionUpdatedAt: ""
    }
  };
}

async function api(path, options = {}) {
  if (useLocalApi) return localApi(path, options);
  try {
    const response = await fetch(path, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload.error || "Request failed");
      error.fromBackend = response.status !== 404;
      throw error;
    }
    return payload;
  } catch (error) {
    if (error.fromBackend) throw error;
    useLocalApi = true;
    return localApi(path, options);
  }
}

async function localApi(path, options = {}) {
  const method = options.method || "GET";
  const body = options.body ? JSON.parse(options.body) : {};
  const user = readLocalJson(LOCAL_USER_KEY, null);
  const authenticated = Boolean(localStorage.getItem(LOCAL_SESSION_KEY));

  if (method === "GET" && path === "/api/session") {
    return { configured: Boolean(user), authenticated, username: authenticated ? user?.username : null, localOnly: true };
  }
  if (method === "POST" && path === "/api/setup") {
    if (user) throw new Error("Login already exists");
    if (!body.username || !body.password || body.password.length < 4) throw new Error("Username and password are required");
    const localUser = { username: body.username.trim(), passwordHash: await localPasswordHash(body.password), createdAt: new Date().toISOString() };
    writeLocalJson(LOCAL_USER_KEY, localUser);
    localStorage.setItem(LOCAL_SESSION_KEY, localUser.username);
    return { ok: true, username: localUser.username };
  }
  if (method === "POST" && path === "/api/login") {
    if (!user) throw new Error("Create login first");
    if (body.username !== user.username || user.passwordHash !== await localPasswordHash(body.password || "")) throw new Error("Wrong username or password");
    localStorage.setItem(LOCAL_SESSION_KEY, user.username);
    return { ok: true, username: user.username };
  }
  if (method === "POST" && path === "/api/logout") {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    return { ok: true };
  }
  if (!authenticated) throw new Error("Login required");
  if (method === "POST" && path === "/api/change-login") {
    if (!user || user.passwordHash !== await localPasswordHash(body.currentPassword || "")) throw new Error("Current password is wrong");
    if (!body.username || !body.password || body.password.length < 4) throw new Error("New username and password are required");
    const localUser = { username: body.username.trim(), passwordHash: await localPasswordHash(body.password), updatedAt: new Date().toISOString() };
    writeLocalJson(LOCAL_USER_KEY, localUser);
    localStorage.removeItem(LOCAL_SESSION_KEY);
    return { ok: true };
  }
  if (method === "GET" && path === "/api/data") return { ...blankState(), ...readLocalJson(LOCAL_RECORDS_KEY, blankState()) };
  if (method === "PUT" && path === "/api/data") {
    writeLocalJson(LOCAL_RECORDS_KEY, { ...blankState(), ...body });
    return { ok: true };
  }
  throw new Error("Not found");
}

function readLocalJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key, data) {
  localStorage.setItem(key, JSON.stringify(data));
}

async function localPasswordHash(password) {
  const text = `merry-welfare:${password}`;
  if (window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
  return String(hash);
}

async function loadRecords() {
  state = { ...blankState(), ...await api("/api/data") };
  normalizeState();
  await ensureConstitutionText();
  if (stateNeedsMigrationSave) {
    stateNeedsMigrationSave = false;
    await api("/api/data", {
      method: "PUT",
      body: JSON.stringify(state)
    });
  }
}

async function saveState() {
  await api("/api/data", {
    method: "PUT",
    body: JSON.stringify(state)
  });
  await saveAutoBackup();
}

function backupPayload() {
  const clean = { ...blankState(), ...state, settings: { ...(state.settings || {}) } };
  clean.settings.autoBackups = [];
  return clean;
}

async function saveAutoBackup() {
  if (!state.settings) return;
  const now = new Date().toISOString();
  const last = state.settings.lastAutoBackupAt ? new Date(state.settings.lastAutoBackupAt).getTime() : 0;
  if (last && Date.now() - last < AUTO_BACKUP_INTERVAL_MS) return;
  const snapshot = {
    id: id("backup"),
    createdAt: now,
    summary: backupCounts(),
    data: backupPayload()
  };
  state.settings.autoBackups = [snapshot, ...(state.settings.autoBackups || [])].slice(0, 5);
  state.settings.lastAutoBackupAt = now;
  await api("/api/data", {
    method: "PUT",
    body: JSON.stringify(state)
  });
}

function id(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function currentMonth() {
  return today().slice(0, 7);
}

function defaultContributionStartMonth() {
  return `${today().slice(0, 4)}-03`;
}

function monthStart(month) {
  return `${month}-01`;
}

function money(value) {
  return Number(value || 0).toLocaleString("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0
  });
}

function moneyExact(value) {
  return Number(value || 0).toLocaleString("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function roundCurrency(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function monthName(month) {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Date(year, monthIndex - 1, 1).toLocaleDateString("en-KE", {
    month: "long",
    year: "numeric"
  });
}

function inMonth(date, month) {
  return String(date || "").slice(0, 7) === month;
}

function monthEnd(month) {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Date(year, monthIndex, 0).toISOString().slice(0, 10);
}

function monthRange(startMonth, endMonth) {
  if (!startMonth || !endMonth) return [];
  const [startYear, startIndex] = startMonth.split("-").map(Number);
  const [endYear, endIndex] = endMonth.split("-").map(Number);
  const current = new Date(startYear, startIndex - 1, 1);
  const end = new Date(endYear, endIndex - 1, 1);
  const months = [];
  while (current <= end) {
    months.push(`${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}`);
    current.setMonth(current.getMonth() + 1);
  }
  return months;
}

function addMonths(month, offset) {
  const [year, monthIndex] = month.split("-").map(Number);
  const next = new Date(year, monthIndex - 1 + offset, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}

function exitPolicyDetails(policy = state.settings?.memberExitRefundPolicy) {
  return EXIT_REFUND_POLICIES[policy] || EXIT_REFUND_POLICIES["no-refund"];
}

function exitPolicyReturnsMonthlyContributions(policy = state.settings?.memberExitRefundPolicy) {
  return ["contributions-only", "contributions-after-debt", "all-welfare-payments", "all-welfare-payments-after-debt", "exceptional-review"].includes(policy);
}

function exitPolicyReturnsRegistration(policy = state.settings?.memberExitRefundPolicy) {
  return ["all-welfare-payments", "all-welfare-payments-after-debt"].includes(policy);
}

function exitPolicyUsesDebtSetoff(policy = state.settings?.memberExitRefundPolicy) {
  return ["contributions-after-debt", "all-welfare-payments-after-debt"].includes(policy);
}

function exitInterestSharePolicyDetails(policy = state.settings?.memberExitInterestSharePolicy) {
  return EXIT_INTEREST_SHARE_POLICIES[policy] || EXIT_INTEREST_SHARE_POLICIES.none;
}

function exitInterestCutoffDetails(cutoff = state.settings?.memberExitInterestShareCutoff) {
  return EXIT_INTEREST_CUTOFFS[cutoff] || EXIT_INTEREST_CUTOFFS["final-contribution-month"];
}

function welfareMemberCountForExit(finalMonth) {
  if (!finalMonth) return 0;
  const cutoff = monthEnd(finalMonth);
  return state.members.filter((member) => {
    if (!member.welfareMember || String(member.joined || "9999-12-31") > cutoff) return false;
    const exitMonth = memberExitMonth(member);
    return !exitMonth || exitMonth > finalMonth;
  }).length;
}

function memberPaidLoanInterest(memberId, asOf = today()) {
  const loanIds = new Set(state.loans
    .filter((loan) => loan.memberId === memberId && loan.issued <= asOf)
    .map((loan) => loan.id));
  return state.loanPayments
    .filter((payment) => loanIds.has(payment.loanId) && payment.date <= asOf)
    .reduce((total, payment) => total + Number(payment.interestPaid || 0), 0);
}

function exitInterestShare(memberId, finalMonth, policy = "none", divisor = 0, asOf = today(), cutoff = "final-contribution-month") {
  const interestAsOf = cutoff === "settlement-date" ? asOf : (finalMonth ? monthEnd(finalMonth) : asOf);
  const interestPaid = memberPaidLoanInterest(memberId, interestAsOf);
  const memberCount = Math.max(1, Number(divisor || welfareMemberCountForExit(finalMonth) || 1));
  const amount = policy === "individual-interest-divided" ? roundCurrency(interestPaid / memberCount) : 0;
  return { policy, cutoff, interestAsOf, interestPaid, divisor: memberCount, amount };
}

function standardExitClause(policy = state.settings?.memberExitRefundPolicy, interestPolicy = state.settings?.memberExitInterestSharePolicy, interestCutoff = state.settings?.memberExitInterestShareCutoff) {
  const contribution = exitPolicyDetails(policy);
  const interest = exitInterestSharePolicyDetails(interestPolicy);
  const cutoff = exitInterestCutoffDetails(interestCutoff);
  return [
    "Exit settlement clause",
    "1. The final contribution month remains recorded as paid. The exit takes effect in the following month, so no later welfare contributions are expected.",
    `2. Contribution option: ${contribution.label}. ${contribution.detail}`,
    `3. Interest option: ${interest.label}. ${interest.detail} Interest timing: ${cutoff.label}. ${cutoff.detail}`,
    "4. Registration fees are non-refundable. An exit benefit is applied to outstanding welfare loan debt before any cash payment where the selected option requires set-off.",
    "5. A loan unpaid after the grace period is recorded as defaulted. The group must record whether recovery is pursued, a repayment plan is agreed, or a partial or full write-off is approved.",
    "6. The exit settlement records recovered by set-off, pending recovery, and any amount approved as unrecoverable. Merry-go and transaction costs remain separate."
  ].join("\n");
}

function lastRecordedMonthlyContributionMonth(memberId, asOf = today()) {
  return state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "monthly" && entry.date <= asOf)
    .map((entry) => entry.date.slice(0, 7))
    .sort()
    .at(-1) || "";
}

function finalContributionMonth(member, fallbackEffectiveMonth = "", asOf = today()) {
  const exit = member?.exit || {};
  if (exit.finalContributionMonth) return exit.finalContributionMonth;
  if (fallbackEffectiveMonth) return addMonths(fallbackEffectiveMonth, -1);
  if (exit.effectiveMonth) return addMonths(exit.effectiveMonth, -1);
  return lastRecordedMonthlyContributionMonth(member?.id, asOf) || currentMonth();
}

function effectiveExitMonth(finalMonth) {
  return finalMonth ? addMonths(finalMonth, 1) : "";
}

function refundableMonthlyContributions(memberId, finalMonth) {
  if (!finalMonth) return 0;
  return state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "monthly" && entry.date <= monthEnd(finalMonth))
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
}

function recordedRegistrationPayment(memberId, finalMonth) {
  if (!finalMonth) return 0;
  return state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "registration" && entry.date <= monthEnd(finalMonth))
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
}

function memberExitRecord(member) {
  return member?.membershipStatus === "exited" && member?.exit?.effectiveMonth ? member.exit : null;
}

function memberExitMonth(member) {
  return memberExitRecord(member)?.effectiveMonth || "";
}

function exitSettlementDate(exit) {
  const value = String(exit?.settlementDate || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function memberLoanPendingAsAt(memberId, asOf = today()) {
  return state.loans
    .filter((loan) => loan.memberId === memberId && loan.issued <= asOf)
    .reduce((totals, loan) => {
      const computed = loanComputed(loan, asOf);
      totals.principal += computed.principalPending;
      totals.interest += computed.interestPending;
      return totals;
    }, { principal: 0, interest: 0 });
}

function exitFinancialAdjustment(member, asOf = today()) {
  const exit = memberExitRecord(member);
  const settlementDate = exitSettlementDate(exit);
  const empty = {
    memberId: member?.id || "",
    settlementDate,
    loanSetoff: 0,
    writeOff: 0,
    loanReduction: 0,
    cashPayout: 0,
    pendingCashPayout: 0,
    cashPayoutStatus: exit?.cashPayoutStatus || "not-paid"
  };
  if (!exit || !settlementDate || settlementDate > asOf) return empty;

  // The original loan rows remain immutable. This captures only the approved exit
  // decision, capped at the member's contract balance on the settlement date.
  const pendingAtSettlement = memberLoanPendingAsAt(member.id, settlementDate);
  const contractBalance = pendingAtSettlement.principal + pendingAtSettlement.interest;
  const loanSetoff = roundCurrency(Math.min(contractBalance, Math.max(0, Number(exit.loanSetoff || 0))));
  const writeOff = roundCurrency(Math.min(Math.max(0, contractBalance - loanSetoff), Math.max(0, Number(exit.writeOffAmount || 0))));
  const cashPayout = roundCurrency(Math.max(0, Number(exit.cashPayout || 0)));
  const cashPaid = exit.cashPayoutStatus === "paid" ? cashPayout : 0;
  return {
    memberId: member.id,
    settlementDate,
    loanSetoff,
    writeOff,
    loanReduction: roundCurrency(loanSetoff + writeOff),
    cashPayout: cashPaid,
    pendingCashPayout: exit.cashPayoutStatus === "paid" ? 0 : cashPayout,
    cashPayoutStatus: exit.cashPayoutStatus || "not-paid"
  };
}

function exitSettlementAdjustmentsAsAt(asOf = today()) {
  const rows = state.members
    .map((member) => ({ member, adjustment: exitFinancialAdjustment(member, asOf) }))
    .filter(({ adjustment }) => adjustment.settlementDate && adjustment.settlementDate <= asOf);
  return rows.reduce((totals, { member, adjustment }) => {
    totals.rows.push({ member, ...adjustment });
    totals.loanSetoff += adjustment.loanSetoff;
    totals.writeOff += adjustment.writeOff;
    totals.loanReduction += adjustment.loanReduction;
    totals.cashPayout += adjustment.cashPayout;
    totals.pendingCashPayout += adjustment.pendingCashPayout;
    return totals;
  }, { rows: [], loanSetoff: 0, writeOff: 0, loanReduction: 0, cashPayout: 0, pendingCashPayout: 0 });
}

function exitSettlementAdjustmentsBetween(startDate, endDate) {
  const asOf = exitSettlementAdjustmentsAsAt(endDate);
  const rows = asOf.rows.filter((row) => row.settlementDate >= startDate && row.settlementDate <= endDate);
  return rows.reduce((totals, row) => {
    totals.rows.push(row);
    totals.loanSetoff += row.loanSetoff;
    totals.writeOff += row.writeOff;
    totals.loanReduction += row.loanReduction;
    totals.cashPayout += row.cashPayout;
    totals.pendingCashPayout += row.pendingCashPayout;
    return totals;
  }, { rows: [], loanSetoff: 0, writeOff: 0, loanReduction: 0, cashPayout: 0, pendingCashPayout: 0 });
}

function adjustedLoanBalancesAsAt(asOf = today()) {
  const byLoan = new Map();
  state.loans
    .filter((loan) => loan.issued <= asOf)
    .forEach((loan) => {
      const computed = loanComputed(loan, asOf);
      byLoan.set(loan.id, {
        loan,
        memberId: loan.memberId,
        contractPrincipal: computed.principalPending,
        contractInterest: computed.interestPending,
        principal: computed.principalPending,
        interest: computed.interestPending,
        setoffReduction: 0,
        writeOffReduction: 0,
        loanReduction: 0
      });
    });
  const adjustments = exitSettlementAdjustmentsAsAt(asOf);
  adjustments.rows.forEach((row) => {
    const memberLoans = [...byLoan.values()]
      .filter((balance) => balance.memberId === row.member.id)
      .sort((a, b) => a.loan.issued.localeCompare(b.loan.issued) || a.loan.id.localeCompare(b.loan.id));
    const applyReduction = (amount, field) => {
      let remaining = Math.max(0, Number(amount || 0));
      ["principal", "interest"].forEach((part) => {
        memberLoans.forEach((balance) => {
          if (remaining <= 0) return;
          const reduction = Math.min(balance[part], remaining);
          balance[part] = roundCurrency(balance[part] - reduction);
          balance[field] = roundCurrency(balance[field] + reduction);
          balance.loanReduction = roundCurrency(balance.loanReduction + reduction);
          remaining = roundCurrency(remaining - reduction);
        });
      });
    };
    // Exit benefits and approved write-offs are applied principal first, to the
    // oldest outstanding loan. This makes the recovery display deterministic.
    applyReduction(row.loanSetoff, "setoffReduction");
    applyReduction(row.writeOff, "writeOffReduction");
  });
  const byMember = new Map();
  [...byLoan.values()].forEach((balance) => {
    const current = byMember.get(balance.memberId) || { principal: 0, interest: 0, contractPrincipal: 0, contractInterest: 0, setoffReduction: 0, writeOffReduction: 0, loanReduction: 0 };
    current.principal += balance.principal;
    current.interest += balance.interest;
    current.contractPrincipal += balance.contractPrincipal;
    current.contractInterest += balance.contractInterest;
    current.setoffReduction += balance.setoffReduction;
    current.writeOffReduction += balance.writeOffReduction;
    current.loanReduction += balance.loanReduction;
    byMember.set(balance.memberId, current);
  });
  const totals = [...byMember.values()].reduce((sum, row) => {
    sum.contractPrincipal += row.contractPrincipal;
    sum.contractInterest += row.contractInterest;
    sum.principal += row.principal;
    sum.interest += row.interest;
    sum.loanReduction += row.loanReduction;
    sum.setoffReduction += row.setoffReduction;
    sum.writeOffReduction += row.writeOffReduction;
    return sum;
  }, { contractPrincipal: 0, contractInterest: 0, principal: 0, interest: 0, loanReduction: 0, setoffReduction: 0, writeOffReduction: 0 });
  return { byLoan, byMember, totals, adjustments };
}

function adjustedLoanBalance(loanId, asOf = today()) {
  const loan = state.loans.find((item) => item.id === loanId);
  const balance = adjustedLoanBalancesAsAt(asOf).byLoan.get(loanId);
  if (!loan || !balance) return { loan, principal: 0, interest: 0, totalPending: 0, contractTotal: 0, setoffReduction: 0, writeOffReduction: 0, loanReduction: 0 };
  return {
    ...balance,
    totalPending: roundCurrency(balance.principal + balance.interest),
    contractTotal: roundCurrency(balance.contractPrincipal + balance.contractInterest)
  };
}

function memberExitRecovery(memberId, asOf = today()) {
  const member = state.members.find((item) => item.id === memberId);
  const exit = memberExitRecord(member);
  const balances = adjustedLoanBalancesAsAt(asOf);
  const balance = balances.byMember.get(memberId) || { principal: 0, interest: 0, contractPrincipal: 0, contractInterest: 0, setoffReduction: 0, writeOffReduction: 0, loanReduction: 0 };
  const contractBalance = roundCurrency(balance.contractPrincipal + balance.contractInterest);
  const remaining = roundCurrency(balance.principal + balance.interest);
  const payments = state.loanPayments
    .filter((payment) => payment.date <= asOf && state.loans.some((loan) => loan.id === payment.loanId && loan.memberId === memberId))
    .reduce((total, payment) => total + Number(payment.principalPaid || 0) + Number(payment.interestPaid || 0), 0);
  let label = "No outstanding loan";
  let tone = "info";
  if (contractBalance > 0) {
    if (remaining <= 0) {
      if (balance.writeOffReduction > 0) {
        label = balance.setoffReduction > 0 ? "Settled - recovery and write-off" : "Fully written off";
        tone = "danger";
      } else {
        label = "Recovered";
      }
    } else if (balance.writeOffReduction > 0) {
      label = "Partially written off";
      tone = "danger";
    } else if (exit?.defaultDisposition?.startsWith("Defaulted -")) {
      label = "Defaulted";
      tone = "danger";
    } else if (balance.setoffReduction > 0 || payments > 0) {
      label = "Partially recovered";
      tone = "warn";
    } else {
      label = "Pending recovery";
      tone = "warn";
    }
  }
  return {
    member,
    exit,
    contractBalance,
    remaining,
    principalRemaining: balance.principal,
    interestRemaining: balance.interest,
    recoveredBySetoff: balance.setoffReduction,
    writtenOff: balance.writeOffReduction,
    directPayments: payments,
    label,
    tone,
    resolved: remaining <= 0
  };
}

function loanRecoveryStatus(loan, asOf = today()) {
  const member = state.members.find((item) => item.id === loan.memberId);
  const exit = memberExitRecord(member);
  const balance = adjustedLoanBalance(loan.id, asOf);
  const computed = loanComputed(loan, asOf);
  if (!exit) return { label: computed.status, tone: computed.status === "Paid" ? "" : ["Overdue", "New loan/double interest"].includes(computed.status) ? "danger" : "warn", balance, resolved: balance.totalPending <= 0 };
  if (balance.totalPending <= 0) {
    if (balance.writeOffReduction > 0) {
      return { label: balance.setoffReduction > 0 ? "Settled - part written off" : "Fully written off", tone: "danger", balance, resolved: true };
    }
    return { label: "Recovered", tone: "", balance, resolved: true };
  }
  const recovery = memberExitRecovery(loan.memberId, asOf);
  return { label: recovery.label, tone: recovery.tone, balance, resolved: false };
}

function recoveryStatusPill(status) {
  return pill(escapeHtml(status.label), status.tone);
}

function exitAuditSnapshot(exit = {}) {
  return {
    finalContributionMonth: exit.finalContributionMonth || "",
    effectiveMonth: exit.effectiveMonth || "",
    settlementDate: exit.settlementDate || "",
    policy: exit.policy || "",
    contributionReturnAmount: Number(exit.contributionReturnAmount || 0),
    interestSharePolicy: exit.interestSharePolicy || "none",
    interestShareCutoff: exit.interestShareCutoff || "",
    interestShareDivisor: Number(exit.interestShareDivisor || 0),
    loanSetoff: Number(exit.loanSetoff || 0),
    cashPayout: Number(exit.cashPayout || 0),
    cashPayoutStatus: exit.cashPayoutStatus || "not-paid",
    defaultDisposition: exit.defaultDisposition || "Not declared",
    writeOffAmount: Number(exit.writeOffAmount || 0),
    writeOffReason: exit.writeOffReason || "",
    approvedBy: exit.approvedBy || "",
    reference: exit.reference || "",
    notes: exit.notes || ""
  };
}

function exitAuditChanges(previous, next) {
  const before = exitAuditSnapshot(previous);
  const after = exitAuditSnapshot(next);
  const labels = {
    finalContributionMonth: "final contribution month",
    effectiveMonth: "exit month",
    settlementDate: "settlement date",
    policy: "exit option",
    contributionReturnAmount: "contribution return",
    interestSharePolicy: "interest option",
    interestShareCutoff: "interest timing",
    interestShareDivisor: "interest divisor",
    loanSetoff: "loan set-off",
    cashPayout: "cash exit payment",
    cashPayoutStatus: "cash payment status",
    defaultDisposition: "recovery decision",
    writeOffAmount: "write-off",
    writeOffReason: "write-off reason",
    approvedBy: "approval",
    reference: "reference",
    notes: "notes"
  };
  return Object.keys(labels).filter((key) => before[key] !== after[key]).map((key) => labels[key]);
}

function appendExitAudit(existingExit, nextExit) {
  const history = Array.isArray(existingExit?.history) ? [...existingExit.history] : [];
  const changes = existingExit ? exitAuditChanges(existingExit, nextExit) : ["exit settlement recorded"];
  if (!changes.length) return history;
  history.push({
    id: id("exit-audit"),
    at: new Date().toISOString(),
    action: existingExit ? "Exit settlement updated" : "Exit recorded",
    approvedBy: nextExit.approvedBy || "",
    details: existingExit ? `Updated ${changes.join(", ")}.` : "Exit, settlement, and recovery decision recorded."
  });
  return history;
}

function appendExitRecoveryAudit(loanId, action, details) {
  const loan = state.loans.find((item) => item.id === loanId);
  const member = loan && state.members.find((item) => item.id === loan.memberId);
  if (!memberExitRecord(member)) return;
  member.exit.history = Array.isArray(member.exit.history) ? member.exit.history : [];
  member.exit.history.push({ id: id("exit-audit"), at: new Date().toISOString(), action, details });
  member.exit.updatedAt = new Date().toISOString();
}

function membershipStatus(member) {
  if (memberExitRecord(member)) return "Exited";
  return member?.active === false ? "Archived" : "Active";
}

function contributionRequiredMonths(member, asOf = today(), effectiveExitMonth = memberExitMonth(member)) {
  const startMonth = member?.contributionStartMonth || "";
  const asOfMonth = asOf.slice(0, 7);
  if (!member?.welfareMember || !startMonth || startMonth > asOfMonth) return [];
  const exitMonth = effectiveExitMonth;
  const endMonth = exitMonth && exitMonth <= asOfMonth ? addMonths(exitMonth, -1) : asOfMonth;
  return startMonth <= endMonth ? monthRange(startMonth, endMonth) : [];
}

function daysAfter(date, days) {
  const [year, month, day] = String(date).slice(0, 10).split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day));
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

function memberName(memberId) {
  return state.members.find((member) => member.id === memberId)?.name || "Unknown member";
}

function normalizeMember(member) {
  if (typeof member.welfareMember !== "boolean") {
    member.welfareMember = true;
    stateNeedsMigrationSave = true;
  }
  if (typeof member.merryMember !== "boolean") {
    member.merryMember = true;
    stateNeedsMigrationSave = true;
  }
  if (typeof member.active !== "boolean") {
    member.active = true;
    stateNeedsMigrationSave = true;
  }
  if (member.welfareMember && !member.merryMember) {
    member.merryMember = true;
    stateNeedsMigrationSave = true;
  }
  if (typeof member.registered !== "boolean") {
    member.registered = false;
    stateNeedsMigrationSave = true;
  }
  if (member.registered && !member.registrationMonth) {
    member.registrationMonth = String(member.joined || today()).slice(0, 7);
    stateNeedsMigrationSave = true;
  }
  if (!member.registered && member.registrationMonth) {
    member.registrationMonth = "";
    stateNeedsMigrationSave = true;
  }
  if (!member.contributionStartMonth) {
    member.contributionStartMonth = earliestMonthlyContributionMonth(member.id) || currentMonth();
    stateNeedsMigrationSave = true;
  }
  if (!member.membershipStatus) {
    member.membershipStatus = member.exit?.effectiveMonth ? "exited" : member.active === false ? "archived" : "active";
    stateNeedsMigrationSave = true;
  }
  if (member.membershipStatus === "exited" && member.exit?.effectiveMonth && member.active !== false) {
    member.active = false;
    stateNeedsMigrationSave = true;
  }
  if (member.exit && !Array.isArray(member.exit.history)) {
    member.exit.history = [];
    stateNeedsMigrationSave = true;
  }
  if (member.membershipStatus === "exited" && !member.exit?.effectiveMonth) {
    member.membershipStatus = "archived";
    stateNeedsMigrationSave = true;
  }
  return member;
}

function normalizeState() {
  state.members.forEach(normalizeMember);
  state.merryObligations ||= [];
  state.loanFeePayments ||= [];
  state.transactionCosts ||= [];
  state.transactionCostPayments ||= [];
  state.settings = {
    reservePercent: DEFAULT_RESERVE_PERCENT,
    maxLendingPercent: DEFAULT_MAX_LENDING_PERCENT,
    maxMemberExposurePercent: DEFAULT_MAX_MEMBER_EXPOSURE_PERCENT,
    maxIndividualLoanAmount: DEFAULT_MAX_INDIVIDUAL_LOAN,
    merryOrder: [...MERRY_ORDER],
    merryCycleStartMonth: "",
    lastBackupAt: "",
    lastAutoBackupAt: "",
    autoBackups: [],
    monthChecklist: {},
    showArchivedMembers: false,
    membersListCollapsed: false,
    memberExitRefundPolicy: "no-refund",
    memberExitNoticeMonths: 0,
    memberExitApproval: "Administrator approval",
    memberExitClause: "",
    memberExitInterestSharePolicy: "none",
    memberExitInterestShareCutoff: "final-contribution-month",
    constitutionText: "",
    constitutionUpdatedAt: "",
    ...(state.settings || {})
  };
  if (!Array.isArray(state.settings.merryOrder) || !state.settings.merryOrder.length) state.settings.merryOrder = [...MERRY_ORDER];
  state.settings.monthChecklist ||= {};
  if (!Array.isArray(state.settings.autoBackups)) state.settings.autoBackups = [];
  if (!EXIT_REFUND_POLICIES[state.settings.memberExitRefundPolicy]) state.settings.memberExitRefundPolicy = "no-refund";
  if (!EXIT_INTEREST_SHARE_POLICIES[state.settings.memberExitInterestSharePolicy]) state.settings.memberExitInterestSharePolicy = "none";
  if (!EXIT_INTEREST_CUTOFFS[state.settings.memberExitInterestShareCutoff]) state.settings.memberExitInterestShareCutoff = "final-contribution-month";
  if (!state.settings.memberExitClause?.trim()) {
    state.settings.memberExitClause = standardExitClause();
    stateNeedsMigrationSave = true;
  }
  migrateTransactionCosts();
  migrateMerryObligations();
}

function migrateTransactionCosts() {
  state.transactionCosts ||= [];
  state.transactionCostPayments ||= [];
  state.loans.forEach((loan) => {
    const amount = loanTransactionCost(loan);
    if (amount <= 0) return;
    const costId = `loan-cost-${loan.id}`;
    if (!state.transactionCosts.some((cost) => cost.id === costId || cost.sourceLoanId === loan.id)) {
      state.transactionCosts.push({
        id: costId,
        memberId: loan.memberId,
        amount,
        date: loan.issued,
        category: "Loan M-Pesa send cost",
        sourceLoanId: loan.id,
        note: `${money(loan.principal)} loan issued ${loan.issued}`
      });
    }
  });
  (state.loanFeePayments || []).forEach((payment) => {
    const loan = state.loans.find((item) => item.id === payment.loanId);
    if (!loan) return;
    const costId = `loan-cost-${loan.id}`;
    const paymentId = `loan-fee-payment-${payment.id}`;
    if (!state.transactionCostPayments.some((item) => item.id === paymentId)) {
      state.transactionCostPayments.push({
        id: paymentId,
        costId,
        amount: Number(payment.amount || 0),
        date: payment.date,
        note: payment.note || "Legacy fee payment"
      });
    }
  });
}

function syncLoanTransactionCost(loan) {
  state.transactionCosts ||= [];
  const existing = state.transactionCosts.find((cost) => cost.sourceLoanId === loan.id);
  const costId = existing?.id || `loan-cost-${loan.id}`;
  const amount = loanTransactionCost(loan);
  const index = state.transactionCosts.findIndex((cost) => cost.id === costId || cost.sourceLoanId === loan.id);
  if (amount <= 0) {
    if (index >= 0) {
      state.transactionCosts.splice(index, 1);
      state.transactionCostPayments = (state.transactionCostPayments || []).filter((payment) => payment.costId !== costId);
    }
    return;
  }
  const cost = {
    id: costId,
    memberId: loan.memberId,
    amount,
    date: loan.issued,
    category: "Loan M-Pesa send cost",
    sourceLoanId: loan.id,
    note: `${money(loan.principal)} loan issued ${loan.issued}`
  };
  upsertById(state.transactionCosts, cost);
}

function migrateMerryObligations() {
  rebuildMerryObligations();
}

function membersFor(group) {
  return state.members.filter((member) => {
    normalizeMember(member);
    if (!member.active) return false;
    if (group === "welfare") return member.welfareMember;
    if (group === "merry") return member.merryMember;
    return true;
  });
}

function memberOptions(selected = "", group = "all") {
  const options = membersFor(group)
    .map((member) => `<option value="${member.id}" ${member.id === selected ? "selected" : ""}>${escapeHtml(member.name)}</option>`)
    .join("");
  return `<option value="">Choose member</option>${options}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function baseInterest(principal) {
  return Math.round(Number(principal || 0) * LOAN_INTEREST_RATE);
}

function loanTypeMeta(type) {
  return LOAN_TYPES[type] || LOAN_TYPES.standard;
}

function loanInterestRate(loan = {}) {
  if (loan.type === "interestFree") return 0;
  if (loan.type === "custom") return Number(loan.interestRate ?? LOAN_INTEREST_RATE);
  if (loan.type === "emergency") return Number(loan.interestRate ?? LOAN_TYPES.emergency.rate);
  return Number(loan.interestRate ?? LOAN_INTEREST_RATE);
}

function loanInterestAmount(loan) {
  return Math.round(Number(loan?.principal || 0) * loanInterestRate(loan));
}

function loanInterestDueAt(loan, asOf = today()) {
  const base = loanInterestAmount(loan);
  return loan.graceRequested && asOf > daysAfter(loan.due, GRACE_DAYS) && base > 0
    ? base * 2
    : base;
}

function mpesaSendCost(amount) {
  const value = Number(amount || 0);
  const band = MPESA_SEND_TARIFFS.find(([min, max]) => value >= min && value <= max);
  return band ? band[2] : 0;
}

function loanTransactionCost(loan) {
  return Number(loan?.transactionCost || 0);
}

function loanPayments(loanId, asOf = "9999-12-31") {
  return state.loanPayments.filter((payment) => payment.loanId === loanId && payment.date <= asOf);
}

function loanPaymentLimits(loanId, paymentId = "", asOf = today()) {
  const loan = state.loans.find((item) => item.id === loanId);
  if (!loan) return null;
  const editingPayment = state.loanPayments.find((payment) => payment.id === paymentId);
  const paid = state.loanPayments
    .filter((payment) => payment.loanId === loanId && payment.id !== paymentId && payment.date <= asOf)
    .reduce((totals, payment) => {
      totals.principal += Number(payment.principalPaid || 0);
      totals.interest += Number(payment.interestPaid || 0);
      return totals;
    }, { principal: 0, interest: 0 });
  const adjusted = adjustedLoanBalance(loanId, asOf);
  const principalRemaining = roundCurrency(Math.max(0, adjusted.principal + Number(editingPayment?.principalPaid || 0)));
  const interestRemaining = roundCurrency(Math.max(0, adjusted.interest + Number(editingPayment?.interestPaid || 0)));
  return {
    loan,
    paid,
    interestDue: loanInterestDueAt(loan, asOf),
    principalRemaining,
    interestRemaining,
    totalRemaining: roundCurrency(principalRemaining + interestRemaining),
    exitSetoff: adjusted.setoffReduction,
    exitWriteOff: adjusted.writeOffReduction
  };
}

function allocateLoanPayment(loanId, amount, allocation = "principal-first", paymentId = "", asOf = today()) {
  const limits = loanPaymentLimits(loanId, paymentId, asOf);
  if (!limits) return null;
  let available = Math.max(0, Number(amount || 0));
  const take = (remaining) => {
    const value = Math.min(available, remaining);
    available -= value;
    return value;
  };
  const interestFirst = allocation === "interest-first";
  const interestPaid = interestFirst ? take(limits.interestRemaining) : 0;
  const principalPaid = take(limits.principalRemaining);
  const allocatedInterest = interestFirst ? interestPaid : take(limits.interestRemaining);
  return {
    ...limits,
    principalPaid,
    interestPaid: allocatedInterest,
    totalApplied: principalPaid + allocatedInterest,
    unallocated: available
  };
}

function loanDebtSettled(loan, asOf = "9999-12-31") {
  const paid = loanPayments(loan.id, asOf).reduce((totals, payment) => {
    totals.principal += Number(payment.principalPaid || 0);
    totals.interest += Number(payment.interestPaid || 0);
    return totals;
  }, { principal: 0, interest: 0 });
  return paid.principal >= Number(loan.principal || 0) && paid.interest >= loanInterestDueAt(loan, asOf);
}

function loanFeePayments(loanId, asOf = "9999-12-31") {
  const cost = (state.transactionCosts || []).find((item) => item.sourceLoanId === loanId);
  const current = cost
    ? (state.transactionCostPayments || [])
      .filter((payment) => payment.costId === cost.id && payment.date <= asOf)
      .map((payment) => ({ ...payment, loanId }))
    : [];
  const separate = (state.loanFeePayments || []).filter((payment) => payment.loanId === loanId && payment.date <= asOf);
  const legacy = state.loanPayments
    .filter((payment) => payment.loanId === loanId && payment.date <= asOf && Number(payment.transactionCostPaid || 0) > 0)
    .map((payment) => ({ id: `legacy-${payment.id}`, loanId, amount: Number(payment.transactionCostPaid || 0), date: payment.date, note: "Recorded with loan payment" }));
  return [...current, ...separate, ...legacy];
}

function loanFeeComputed(loan, asOf = "9999-12-31") {
  const cost = (state.transactionCosts || []).find((item) => item.sourceLoanId === loan.id);
  const expected = Number(cost?.amount ?? loanTransactionCost(loan));
  const paid = transactionCostPaid(cost?.id || `loan-cost-${loan.id}`, asOf);
  const clearedWithLoan = expected > 0 && loanDebtSettled(loan, asOf);
  const pending = clearedWithLoan ? 0 : Math.max(0, expected - paid);
  return { expected, paid, pending, clearedWithLoan, status: expected <= 0 ? "No fee" : clearedWithLoan ? "Cleared with loan" : paid >= expected ? "Paid" : "Pending" };
}

function transactionCostPaid(costId, asOf = "9999-12-31") {
  return (state.transactionCostPayments || [])
    .filter((payment) => payment.costId === costId && payment.date <= asOf)
    .reduce((total, payment) => total + Number(payment.amount || 0), 0);
}

function transactionCostComputed(cost, asOf = "9999-12-31") {
  const expected = Number(cost.amount || 0);
  const paid = transactionCostPaid(cost.id, asOf);
  const linkedLoan = cost.sourceLoanId ? state.loans.find((loan) => loan.id === cost.sourceLoanId) : null;
  const clearedWithLoan = Boolean(linkedLoan && expected > 0 && loanDebtSettled(linkedLoan, asOf));
  const pending = clearedWithLoan ? 0 : Math.max(0, expected - paid);
  const administrativeCleared = clearedWithLoan ? Math.max(0, expected - paid) : 0;
  return {
    expected,
    paid,
    pending,
    clearedWithLoan,
    administrativeCleared,
    status: expected <= 0 ? "No cost" : clearedWithLoan ? "Cleared with loan" : pending > 0 ? "Pending" : "Paid"
  };
}

function transactionCostSummary(asOf = "9999-12-31", filterMemberId = "") {
  const rows = (state.transactionCosts || [])
    .filter((cost) => cost.date <= asOf)
    .filter((cost) => !filterMemberId || cost.memberId === filterMemberId)
    .map((cost) => ({ cost, computed: transactionCostComputed(cost, asOf) }));
  return rows.reduce((totals, row) => {
    totals.expected += row.computed.expected;
    totals.paid += row.computed.paid;
    totals.pending += row.computed.pending;
    totals.administrativeCleared += row.computed.administrativeCleared || 0;
    return totals;
  }, { expected: 0, paid: 0, pending: 0, administrativeCleared: 0, rows });
}

function loanComputed(loan, asOf = today()) {
  const paid = loanPayments(loan.id, asOf).reduce((totals, payment) => {
    totals.principal += Number(payment.principalPaid || 0);
    totals.interest += Number(payment.interestPaid || 0);
    return totals;
  }, { principal: 0, interest: 0 });
  const interest = loanInterestDueAt(loan, asOf);
  const transactionCost = loanTransactionCost(loan);
  const principalPending = Math.max(0, Number(loan.principal) - paid.principal);
  const interestPending = Math.max(0, interest - paid.interest);
  const transactionCostPending = loanFeeComputed(loan, asOf).pending;
  const graceUntil = loan.graceRequested ? daysAfter(loan.due, GRACE_DAYS) : "";
  let status = "Open";
  if (principalPending === 0 && interestPending === 0) status = "Paid";
  else if (loan.graceRequested && asOf > graceUntil) status = "New loan/double interest";
  else if (loan.graceRequested && asOf > loan.due) status = "Grace period";
  else if (asOf > loan.due) status = "Overdue";
  return { paid, interest, transactionCost, principalPending, interestPending, transactionCostPending, totalPending: principalPending + interestPending, graceUntil, status };
}

function loanWasLate(loan, asOf = today()) {
  const payments = loanPayments(loan.id, asOf);
  if (!payments.length) return asOf > loan.due;
  return payments.some((payment) => payment.date > loan.due);
}

function loanPaidOffDate(loan, asOf = "9999-12-31") {
  const payments = [...loanPayments(loan.id, asOf)].sort((a, b) => a.date.localeCompare(b.date));
  let principalPaid = 0;
  let interestPaid = 0;
  for (const payment of payments) {
    principalPaid += Number(payment.principalPaid || 0);
    interestPaid += Number(payment.interestPaid || 0);
    const expectedInterest = loanComputed(loan, payment.date).interest;
    if (principalPaid >= Number(loan.principal || 0) && interestPaid >= expectedInterest) return payment.date;
  }
  return "";
}

function loanDefaultStatus(loan, asOf = today()) {
  const graceUntil = daysAfter(loan.due, GRACE_DAYS);
  const paidOffDate = loanPaidOffDate(loan, asOf);
  const approvedAdjustment = Boolean(loan.extensionApproved || loan.restructureApproved || loan.restructured);
  const outstanding = loan.issued <= asOf && loanComputed(loan, asOf).totalPending > 0;
  const defaulted = !approvedAdjustment && (
    (paidOffDate && paidOffDate > graceUntil)
    || (!paidOffDate && asOf > graceUntil && outstanding)
  );
  return { loan, graceUntil, paidOffDate, approvedAdjustment, outstanding, defaulted };
}

function welfareReport(month) {
  const welfareRows = state.welfare.filter((entry) => inMonth(entry.date, month));
  const loansGiven = state.loans.filter((loan) => inMonth(loan.issued, month));
  const payments = state.loanPayments.filter((payment) => inMonth(payment.date, month));
  const asOf = monthEnd(month);
  const reportLoans = loansGiven.map((loan) => loanComputed(loan, asOf));
  const activeLoans = state.loans.filter((loan) => loan.issued <= asOf).map((loan) => loanComputed(loan, asOf));
  const adjustedLoans = adjustedLoanBalancesAsAt(asOf);
  const exitSettlements = exitSettlementAdjustmentsBetween(monthStart(month), asOf);
  const defaultedLoans = state.loans.filter((loan) => loan.issued <= asOf && loanDefaultStatus(loan, asOf).defaulted && (adjustedLoans.byLoan.get(loan.id)?.principal || 0) + (adjustedLoans.byLoan.get(loan.id)?.interest || 0) > 0);
  const lateLoans = loansGiven.filter((loan) => loanWasLate(loan, asOf));
  return {
    registration: sum(welfareRows.filter((row) => row.type === "registration"), "amount"),
    monthly: sum(welfareRows.filter((row) => row.type === "monthly"), "amount"),
    other: sum(welfareRows.filter((row) => row.type === "other"), "amount"),
    loansGiven: sum(loansGiven, "principal"),
    interestExpected: loansGiven.reduce((total, loan) => total + loanInterestAmount(loan), 0),
    currentInterestCharged: reportLoans.reduce((total, loan) => total + loan.interest, 0),
    principalPaid: sum(payments, "principalPaid"),
    interestEarned: sum(payments, "interestPaid"),
    principalPaidForMonthLoans: loansGiven.reduce((total, loan) => total + loanComputed(loan, asOf).paid.principal, 0),
    interestPaidForMonthLoans: loansGiven.reduce((total, loan) => total + loanComputed(loan, asOf).paid.interest, 0),
    pendingPrincipal: loansGiven.reduce((total, loan) => total + (adjustedLoans.byLoan.get(loan.id)?.principal || 0), 0),
    pendingInterest: loansGiven.reduce((total, loan) => total + (adjustedLoans.byLoan.get(loan.id)?.interest || 0), 0),
    allPendingPrincipal: adjustedLoans.totals.principal,
    allPendingInterest: adjustedLoans.totals.interest,
    activeLoanCount: [...adjustedLoans.byMember.values()].filter((row) => row.principal + row.interest > 0).length,
    exitLoanSetoff: exitSettlements.loanSetoff,
    exitWriteOff: exitSettlements.writeOff,
    exitCashPayout: exitSettlements.cashPayout,
    pendingExitCashPayout: exitSettlements.pendingCashPayout,
    overdue: state.loans.filter((loan) => loan.issued <= asOf && ["Overdue", "New loan/double interest"].includes(loanComputed(loan, asOf).status) && (adjustedLoans.byLoan.get(loan.id)?.principal || 0) + (adjustedLoans.byLoan.get(loan.id)?.interest || 0) > 0).length,
    late: lateLoans.length,
    defaulted: defaultedLoans.length
  };
}

function welfareTotalsBetween(startDate, endDate) {
  const welfareRows = state.welfare.filter((entry) => entry.date >= startDate && entry.date <= endDate);
  const loansGiven = state.loans.filter((loan) => loan.issued >= startDate && loan.issued <= endDate);
  const payments = state.loanPayments.filter((payment) => payment.date >= startDate && payment.date <= endDate);
  const registration = sum(welfareRows.filter((row) => row.type === "registration"), "amount");
  const monthly = sum(welfareRows.filter((row) => row.type === "monthly"), "amount");
  const other = sum(welfareRows.filter((row) => row.type === "other"), "amount");
  const principalIn = sum(payments, "principalPaid");
  const interestIn = sum(payments, "interestPaid");
  const principalOut = sum(loansGiven, "principal");
  const exitSettlements = exitSettlementAdjustmentsBetween(startDate, endDate);
  const exitSettlementReduction = exitSettlements.loanReduction + exitSettlements.cashPayout;
  return {
    registration,
    monthly,
    other,
    principalIn,
    interestIn,
    principalOut,
    exitLoanSetoff: exitSettlements.loanSetoff,
    exitWriteOff: exitSettlements.writeOff,
    exitCashPayout: exitSettlements.cashPayout,
    pendingExitCashPayout: exitSettlements.pendingCashPayout,
    exitSettlementReduction,
    totalWelfareIn: registration + monthly + other + principalIn + interestIn,
    totalWelfareOut: principalOut + exitSettlementReduction,
    netWelfare: registration + monthly + other + principalIn + interestIn - principalOut - exitSettlementReduction
  };
}

function cumulativeWelfareReport(month) {
  return welfarePositionAsAt(monthEnd(month));
}

function welfareLedgerForMonth(month) {
  const opening = welfarePositionAsAt(daysAfter(monthStart(month), -1));
  const movement = welfareTotalsBetween(monthStart(month), monthEnd(month));
  const closing = welfarePositionAsAt(monthEnd(month));
  return {
    opening,
    movement,
    closing,
    valueAdded: closing.totalValue - opening.totalValue
  };
}

function welfareValueSummary(month) {
  const report = welfareReport(month);
  const ledger = welfareLedgerForMonth(month);
  const contributions = report.registration + report.monthly + report.other;
  const subtotalBeforeInterest = ledger.opening.totalValue + contributions;
  return {
    report,
    ledger,
    contributions,
    subtotalBeforeInterest,
    newLoanInterest: report.currentInterestCharged,
    closingTotal: ledger.closing.totalValue,
    cashIn: ledger.movement.totalWelfareIn,
    cashOut: ledger.movement.principalOut,
    exitSettlementReduction: ledger.movement.exitSettlementReduction
  };
}

function financialDataQualityWarnings(asOf = "9999-12-31") {
  return state.loanPayments
    .filter((payment) => payment.date <= asOf)
    .flatMap((payment) => {
      const loan = state.loans.find((item) => item.id === payment.loanId);
      if (!loan) return [];
      const priorPaid = state.loanPayments
        .filter((item) => item.loanId === loan.id && item.id !== payment.id && item.date <= payment.date)
        .reduce((totals, item) => {
          totals.principal += Number(item.principalPaid || 0);
          totals.interest += Number(item.interestPaid || 0);
          return totals;
        }, { principal: 0, interest: 0 });
      const principalRemaining = Math.max(0, Number(loan.principal || 0) - priorPaid.principal);
      const interestRemaining = Math.max(0, loanInterestDueAt(loan, payment.date) - priorPaid.interest);
      const warnings = [];
      if (Number(payment.principalPaid || 0) > principalRemaining) {
        warnings.push(`${memberName(loan.memberId)} has a principal payment above the remaining principal on ${payment.date}.`);
      }
      if (Number(payment.interestPaid || 0) > interestRemaining) {
        warnings.push(`${memberName(loan.memberId)} has an interest payment above the remaining interest on ${payment.date}.`);
      }
      return warnings;
    });
}

function financialReconciliation(month) {
  const value = welfareValueSummary(month);
  const expectedClosing = value.ledger.opening.totalValue + value.contributions + value.newLoanInterest - value.exitSettlementReduction;
  const actualClosing = value.closingTotal;
  return {
    month,
    openingPosition: value.ledger.opening.totalValue,
    contributions: value.contributions,
    interestCharged: value.newLoanInterest,
    exitSettlementReduction: value.exitSettlementReduction,
    expectedClosing,
    actualClosing,
    difference: actualClosing - expectedClosing,
    warnings: financialDataQualityWarnings(monthEnd(month))
  };
}

function currentWelfareBalance() {
  return welfarePositionAsAt("9999-12-31");
}

function welfarePositionAsAt(asOf) {
  const welfareRows = state.welfare.filter((entry) => entry.date <= asOf);
  const loansGiven = state.loans.filter((loan) => loan.issued <= asOf);
  const payments = state.loanPayments.filter((payment) => payment.date <= asOf);
  const welfareIn = sum(welfareRows, "amount");
  const principalPaid = sum(payments, "principalPaid");
  const interestPaid = sum(payments, "interestPaid");
  const principalOut = sum(loansGiven, "principal");
  const adjustedLoans = adjustedLoanBalancesAsAt(asOf);
  const rawKitCash = welfareIn + principalPaid + interestPaid - principalOut;
  const kitCash = roundCurrency(rawKitCash - adjustedLoans.adjustments.cashPayout);
  const pending = {
    principal: adjustedLoans.totals.principal,
    interest: adjustedLoans.totals.interest
  };
  return {
    welfareIn,
    principalPaid,
    interestPaid,
    principalOut,
    rawKitCash,
    kitCash,
    contractPendingPrincipal: adjustedLoans.totals.contractPrincipal,
    contractPendingInterest: adjustedLoans.totals.contractInterest,
    exitLoanSetoff: adjustedLoans.adjustments.loanSetoff,
    exitWriteOff: adjustedLoans.adjustments.writeOff,
    exitLoanReduction: adjustedLoans.totals.loanReduction,
    exitCashPayout: adjustedLoans.adjustments.cashPayout,
    pendingExitCashPayout: adjustedLoans.adjustments.pendingCashPayout,
    pendingPrincipal: pending.principal,
    pendingInterest: pending.interest,
    pendingTransactionCost: 0,
    pendingTotal: pending.principal + pending.interest,
    estimatedPosition: kitCash + pending.principal + pending.interest,
    totalValue: kitCash + pending.principal + pending.interest
  };
}

function reserveStatus(extraLoanAmount = 0) {
  const totals = currentWelfareBalance();
  const percent = Number(state.settings?.reservePercent ?? DEFAULT_RESERVE_PERCENT);
  const required = Math.round(totals.totalValue * (percent / 100));
  const balance = totals.kitCash - Number(extraLoanAmount || 0);
  return {
    ...totals,
    percent,
    required,
    balance,
    deficit: Math.max(0, required - balance),
    below: balance < required
  };
}

function creditClassification(score) {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Good";
  if (score >= 50) return "Fair";
  return "Not eligible pending review";
}

function scoreBandFor(score) {
  if (score >= 85) return { label: "85-100: 100% of personal ceiling", share: 1 };
  if (score >= 70) return { label: "70-84: 75% of personal ceiling", share: 0.75 };
  if (score >= 50) return { label: "50-69: 50% of personal ceiling", share: 0.5 };
  return { label: "Below 50: Not eligible pending review", share: 0 };
}

function recordedMonthlyContributions(memberId, asOf = today()) {
  return state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "monthly" && entry.date <= asOf)
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
}

function memberLoanEligibility(memberId, asOf = today()) {
  const member = state.members.find((item) => item.id === memberId);
  const registrationPaid = state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "registration" && entry.date <= asOf)
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
  const requiredMonths = contributionRequiredMonths(member, asOf);
  let consecutiveMonthlyContributions = 0;
  let longestConsecutiveMonthlyContributions = 0;
  requiredMonths.forEach((month) => {
    if (contributionStatusForMonth(memberId, month, asOf).status === "Paid") {
      consecutiveMonthlyContributions += 1;
      longestConsecutiveMonthlyContributions = Math.max(longestConsecutiveMonthlyContributions, consecutiveMonthlyContributions);
    } else {
      consecutiveMonthlyContributions = 0;
    }
  });
  const registrationComplete = Boolean(member?.registered) && registrationPaid >= WELFARE_REGISTRATION;
  const contributionHistoryMet = longestConsecutiveMonthlyContributions >= 3;
  return {
    member,
    registrationPaid,
    registrationComplete,
    longestConsecutiveMonthlyContributions,
    contributionHistoryMet,
    eligible: Boolean(member?.active !== false && member?.welfareMember && registrationComplete && contributionHistoryMet)
  };
}

function memberDefaultReduction(memberId, asOf = today()) {
  const defaults = state.loans
    .filter((loan) => loan.memberId === memberId && loan.issued <= asOf)
    .map((loan) => loanDefaultStatus(loan, asOf))
    .filter((status) => status.defaulted);
  const awaitingNextLoan = defaults.filter((status) => !state.loans.some((loan) => (
    loan.memberId === memberId
    && loan.id !== status.loan.id
    && loan.issued > status.graceUntil
    && loan.issued <= asOf
  )));
  return {
    defaults,
    awaitingNextLoan,
    reductionApplies: awaitingNextLoan.length > 0,
    multiplier: awaitingNextLoan.length ? 0.5 : 1
  };
}

function memberCreditScore(memberId, asOf = today()) {
  const statement = memberContributionStatement(memberId, {}, asOf);
  const member = statement.member;
  if (!member) return { score: 0, classification: "Not eligible pending review", breakdown: [], statement };
  const requiredMonths = statement.summary.requiredMonths || 0;
  const goodMonths = statement.summary.monthsContributed + (statement.summary.partialMonths * 0.5);
  const contributionRatio = requiredMonths ? goodMonths / requiredMonths : 1;
  const loans = state.loans.filter((loan) => loan.memberId === memberId && loan.issued <= asOf);
  const loanRows = loans.map((loan) => ({ loan, computed: loanComputed(loan, asOf), paidOffDate: loanPaidOffDate(loan, asOf), default: loanDefaultStatus(loan, asOf) }));
  const settled = loanRows.filter((row) => row.computed.status === "Paid" || row.paidOffDate);
  const repaymentRatio = loans.length ? (loans.length - loanRows.filter((row) => row.default.defaulted).length) / loans.length : 1;
  const successfulRepaymentRatio = loans.length ? settled.length / loans.length : 0;
  const expectedInterest = loans.reduce((total, loan) => total + loanInterestAmount(loan), 0);
  const interestPaid = state.loanPayments
    .filter((payment) => payment.date <= asOf && loans.some((loan) => loan.id === payment.loanId))
    .reduce((total, payment) => total + Number(payment.interestPaid || 0), 0);
  const interestRatio = expectedInterest > 0 ? Math.min(1, interestPaid / expectedInterest) : 1;
  const totalBorrowed = loans.reduce((total, loan) => total + Number(loan.principal || 0), 0);
  const currentObligations = Number(statement.summary.currentOutstandingObligations || 0);
  const debtBase = Math.max(1, totalBorrowed, recordedMonthlyContributions(memberId, asOf) * 2);
  const debtRatio = Math.min(1, currentObligations / debtBase);
  const breakdown = [
    { label: "Contribution consistency", score: Math.round(Math.max(0, Math.min(30, contributionRatio * 30))), max: 30 },
    { label: "Repayment history and defaults", score: Math.round(Math.max(0, Math.min(35, repaymentRatio * 35))), max: 35 },
    { label: "Previous borrowing and successful repayment", score: Math.round(Math.max(0, Math.min(20, successfulRepaymentRatio * 20))), max: 20 },
    { label: "Interest generated for the Group", score: Math.round(Math.max(0, Math.min(5, interestRatio * 5))), max: 5 },
    { label: "Current repayment capacity and outstanding debt", score: Math.round(Math.max(0, Math.min(10, (1 - debtRatio) * 10))), max: 10 }
  ];
  const score = breakdown.reduce((total, item) => total + item.score, 0);
  return { score, classification: creditClassification(score), breakdown, statement, defaults: loanRows.filter((row) => row.default.defaulted) };
}

function groupLendingSettings() {
  return {
    maxLendingPercent: numberOr(state.settings?.maxLendingPercent, DEFAULT_MAX_LENDING_PERCENT),
    reservePercent: numberOr(state.settings?.reservePercent, DEFAULT_RESERVE_PERCENT),
    maxMemberExposurePercent: numberOr(state.settings?.maxMemberExposurePercent, DEFAULT_MAX_MEMBER_EXPOSURE_PERCENT),
    maxIndividualLoanAmount: numberOr(state.settings?.maxIndividualLoanAmount, DEFAULT_MAX_INDIVIDUAL_LOAN)
  };
}

function groupLendingStatus(extraLoanAmount = 0, memberId = "", asOf = today()) {
  const settings = groupLendingSettings();
  const welfare = welfarePositionAsAt(asOf);
  const adjustedLoans = adjustedLoanBalancesAsAt(asOf);
  const outstandingLoans = adjustedLoans.totals.principal;
  const memberOutstanding = memberId ? adjustedLoans.byMember.get(memberId)?.principal || 0 : 0;
  const totalFunds = Math.max(0, welfare.kitCash + outstandingLoans);
  const maxPermittedLending = Math.round(totalFunds * (settings.maxLendingPercent / 100));
  const reserveAmount = Math.round(totalFunds * (settings.reservePercent / 100));
  const availableLendingCapacity = Math.max(0, maxPermittedLending - outstandingLoans);
  const availableAfterReserve = Math.max(0, welfare.kitCash - reserveAmount);
  const projectedOutstanding = outstandingLoans + Number(extraLoanAmount || 0);
  const projectedMemberOutstanding = memberOutstanding + Number(extraLoanAmount || 0);
  const exposurePercent = projectedOutstanding ? Math.round((projectedMemberOutstanding / projectedOutstanding) * 100) : 0;
  const usedPercent = maxPermittedLending ? Math.round((projectedOutstanding / maxPermittedLending) * 100) : 0;
  const status = projectedOutstanding > maxPermittedLending || welfare.kitCash - Number(extraLoanAmount || 0) < reserveAmount || exposurePercent > settings.maxMemberExposurePercent
    ? "RED"
    : usedPercent >= 85 || exposurePercent >= settings.maxMemberExposurePercent * 0.85
      ? "AMBER"
      : "GREEN";
  return {
    ...settings,
    totalWelfareFunds: totalFunds,
    kitCash: welfare.kitCash,
    outstandingLoans,
    memberOutstanding,
    maxPermittedLending,
    availableLendingCapacity,
    reserveAmount,
    availableAfterReserve,
    currentExposurePercent: exposurePercent,
    projectedOutstanding,
    projectedMemberOutstanding,
    status
  };
}

function recommendedBorrowing(memberId, requestedAmount = 0, editingLoanId = "", asOf = today()) {
  const existingLoan = state.loans.find((loan) => loan.id === editingLoanId);
  const extraAmount = Math.max(0, Number(requestedAmount || 0) - Number(existingLoan?.principal || 0));
  const credit = memberCreditScore(memberId, asOf);
  const group = groupLendingStatus(extraAmount, memberId, asOf);
  const eligibility = memberLoanEligibility(memberId, asOf);
  const defaultReduction = memberDefaultReduction(memberId, asOf);
  const scoreBand = scoreBandFor(credit.score);
  const recordedContributions = recordedMonthlyContributions(memberId, asOf);
  const normalPersonalCeiling = recordedContributions * 2;
  const defaultAdjustedCeiling = Math.round(normalPersonalCeiling * defaultReduction.multiplier);
  const scoreBasedCeiling = Math.round(defaultAdjustedCeiling * scoreBand.share);
  const personalAvailable = eligibility.eligible
    ? Math.max(0, scoreBasedCeiling - Number(credit.statement.summary.currentOutstandingObligations || 0))
    : 0;
  const exposureLimit = Math.max(0, Math.round((group.outstandingLoans + group.availableLendingCapacity) * (group.maxMemberExposurePercent / 100)) - group.memberOutstanding);
  const recommendedMaximum = Math.max(0, Math.min(group.maxIndividualLoanAmount, personalAvailable, group.availableLendingCapacity, group.availableAfterReserve, exposureLimit));
  const warnings = [];
  if (!eligibility.registrationComplete) warnings.push(`Loan eligibility needs a recorded ${money(WELFARE_REGISTRATION)} registration fee and Registered status.`);
  if (!eligibility.contributionHistoryMet) warnings.push(`Loan eligibility needs 3 consecutive paid monthly contributions; the recorded best streak is ${eligibility.longestConsecutiveMonthlyContributions}.`);
  if (!scoreBand.share) warnings.push("Credit score is below 50 and needs group review before a new loan.");
  if (defaultReduction.reductionApplies) warnings.push("A recorded default makes this member's next normal-loan ceiling 50% of the personal ceiling. This does not change any existing debt.");
  if (Number(requestedAmount || 0) > recommendedMaximum) warnings.push(`Requested amount exceeds recommended maximum by ${money(Number(requestedAmount || 0) - recommendedMaximum)}`);
  if (Number(requestedAmount || 0) > group.maxIndividualLoanAmount) warnings.push(`Requested amount exceeds the additional group cap of ${money(group.maxIndividualLoanAmount)}`);
  if (extraAmount > group.availableLendingCapacity) warnings.push(`Group lending capacity would be exceeded by ${money(extraAmount - group.availableLendingCapacity)}`);
  if (extraAmount > group.availableAfterReserve) warnings.push(`Minimum reserve would be violated by ${money(extraAmount - group.availableAfterReserve)}`);
  if (group.currentExposurePercent > group.maxMemberExposurePercent) warnings.push(`Member exposure would be ${group.currentExposurePercent}% against a ${group.maxMemberExposurePercent}% limit`);
  return {
    requestedAmount: Number(requestedAmount || 0),
    currentOutstanding: credit.statement.summary.currentLoanBalance || 0,
    credit,
    group,
    eligibility,
    defaultReduction,
    scoreBand,
    recordedContributions,
    normalPersonalCeiling,
    defaultAdjustedCeiling,
    scoreBasedCeiling,
    personalAvailable,
    recommendedMaximum,
    availableBorrowingCapacity: recommendedMaximum,
    remainingAfterRequest: Math.max(0, recommendedMaximum - Number(requestedAmount || 0)),
    warnings
  };
}

function activityMonths() {
  const months = new Set();
  state.welfare.forEach((entry) => months.add(entry.date.slice(0, 7)));
  state.loans.forEach((loan) => months.add(loan.issued.slice(0, 7)));
  state.loanPayments.forEach((payment) => months.add(payment.date.slice(0, 7)));
  state.transactionCosts.forEach((cost) => months.add(cost.date.slice(0, 7)));
  state.transactionCostPayments.forEach((payment) => {
    const cost = state.transactionCosts.find((item) => item.id === payment.costId);
    if (cost || payment.date) months.add(String(payment.date || cost?.date).slice(0, 7));
  });
  state.merryContributions.forEach((entry) => months.add(entry.month));
  state.merryPayouts.forEach((entry) => months.add(entry.month));
  return [...months].filter(Boolean).sort();
}

function kpiPeriodMonths(period = "6", reportMonth = currentMonth()) {
  const months = activityMonths().filter((month) => month <= reportMonth);
  if (period === "all") {
    const start = months[0] || reportMonth;
    return monthRange(start, reportMonth);
  }
  const count = Number(period) || 6;
  return monthRange(addMonths(reportMonth, -(count - 1)), reportMonth);
}

function monthFinancialMovement(month) {
  const start = monthStart(month);
  const end = monthEnd(month);
  const welfare = welfareTotalsBetween(start, end);
  const contributions = welfare.registration + welfare.monthly + welfare.other;
  const loansIssued = welfare.principalOut;
  const loanRepayments = welfare.principalIn + welfare.interestIn;
  const costs = (state.transactionCosts || []).filter((cost) => inMonth(cost.date, month));
  const transactionCosts = sum(costs, "amount");
  // Transaction costs are separately settled between the treasurer and members, not welfare cash movement.
  const expenses = 0;
  const moneyIn = contributions + loanRepayments;
  const exitSettlements = welfare.exitSettlementReduction;
  const moneyOut = loansIssued + exitSettlements;
  const balance = welfarePositionAsAt(end);
  return {
    month,
    contributions,
    interestEarned: welfare.interestIn,
    loanRepayments,
    principalRepaid: welfare.principalIn,
    loansIssued,
    expenses,
    transactionCosts,
    exitSettlements,
    moneyIn,
    moneyOut,
    outstandingLoans: balance.pendingPrincipal,
    welfareFund: balance.estimatedPosition,
    availableCash: balance.kitCash
  };
}

function percentChange(current, previous) {
  if (!previous) return { value: null, label: "No previous-month data" };
  const value = ((current - previous) / Math.abs(previous)) * 100;
  const arrow = value >= 0 ? "up" : "down";
  return { value, label: `${arrow === "up" ? "Up" : "Down"} ${Math.abs(value).toFixed(1)}% from previous month`, arrow };
}

function financialKpis(period = "6", reportMonth = currentMonth()) {
  const months = kpiPeriodMonths(period, reportMonth);
  const rows = months.map(monthFinancialMovement);
  const startDate = monthStart(months[0] || reportMonth);
  const endDate = monthEnd(months[months.length - 1] || reportMonth);
  const closing = welfarePositionAsAt(endDate);
  const group = groupLendingStatus(0, "", endDate);
  const adjustedLoans = adjustedLoanBalancesAsAt(endDate);
  const overdueLoans = state.loans.filter((loan) => loan.issued <= endDate && ["Overdue", "New loan/double interest"].includes(loanComputed(loan, endDate).status) && (adjustedLoans.byLoan.get(loan.id)?.principal || 0) + (adjustedLoans.byLoan.get(loan.id)?.interest || 0) > 0).length;
  const current = monthFinancialMovement(reportMonth);
  const previous = monthFinancialMovement(addMonths(reportMonth, -1));
  const totals = rows.reduce((sum, row) => {
    sum.contributions += row.contributions;
    sum.interestEarned += row.interestEarned;
    sum.loanRepayments += row.loanRepayments;
    sum.loansIssued += row.loansIssued;
    sum.expenses += row.expenses;
    sum.transactionCosts += row.transactionCosts;
    sum.moneyIn += row.moneyIn;
    sum.moneyOut += row.moneyOut;
    return sum;
  }, { contributions: 0, interestEarned: 0, loanRepayments: 0, loansIssued: 0, expenses: 0, transactionCosts: 0, moneyIn: 0, moneyOut: 0 });
  return {
    period,
    reportMonth,
    months,
    startDate,
    endDate,
    rows,
    totals,
    cards: {
      totalWelfareFunds: closing.estimatedPosition,
      availableCash: closing.kitCash,
      outstandingLoans: closing.pendingPrincipal,
      totalContributions: totals.contributions,
      interestEarned: totals.interestEarned,
      loanRepayments: totals.loanRepayments,
      expenses: totals.expenses,
      transactionCosts: totals.transactionCosts,
      activeMembers: state.members.filter((member) => member.active !== false).length,
      overdueLoans,
      groupLoanExposurePercent: group.maxPermittedLending ? Math.round((group.outstandingLoans / group.maxPermittedLending) * 100) : 0
    },
    comparisons: {
      contributions: percentChange(current.contributions, previous.contributions),
      moneyIn: percentChange(current.moneyIn, previous.moneyIn),
      loansIssued: percentChange(current.loansIssued, previous.loansIssued)
    },
    cashPosition: {
      availableCash: closing.kitCash,
      outstandingLoans: closing.pendingPrincipal,
      receivables: closing.pendingInterest,
      transactionCostsTracked: totals.transactionCosts
    }
  };
}

function financialAlerts(reportMonth = currentMonth()) {
  const asOf = monthEnd(reportMonth);
  const alerts = [];
  const adjustedLoans = adjustedLoanBalancesAsAt(asOf);
  const missedRows = membersFor("welfare")
    .map((member) => ({ member, status: contributionStatusForMonth(member.id, reportMonth, asOf) }))
    .filter((row) => row.status.status === "Missed");
  if (missedRows.length) alerts.push({ severity: "RED", message: `${missedRows.length} member${missedRows.length === 1 ? "" : "s"} have missed ${monthName(reportMonth)} contributions.`, target: "welfare-detail" });
  const overdue = state.loans.filter((loan) => loan.issued <= asOf && ["Overdue", "New loan/double interest"].includes(loanComputed(loan, asOf).status) && (adjustedLoans.byLoan.get(loan.id)?.principal || 0) + (adjustedLoans.byLoan.get(loan.id)?.interest || 0) > 0);
  if (overdue.length) alerts.push({ severity: "RED", message: `${overdue.length} loan${overdue.length === 1 ? "" : "s"} are overdue.`, target: "welfare-detail" });
  const approaching = state.loans.filter((loan) => {
    const computed = loanComputed(loan, asOf);
    return computed.status !== "Paid" && adjustedLoans.byLoan.get(loan.id) && (adjustedLoans.byLoan.get(loan.id).principal + adjustedLoans.byLoan.get(loan.id).interest) > 0 && loan.due >= asOf && loan.due <= daysAfter(asOf, 7);
  });
  if (approaching.length) alerts.push({ severity: "AMBER", message: `${approaching.length} loan${approaching.length === 1 ? "" : "s"} are approaching due date within 7 days.`, target: "loans" });
  const aboveLimit = membersFor("welfare").filter((member) => {
    const decision = recommendedBorrowing(member.id, 0, "", asOf);
    return decision.currentOutstanding > decision.recommendedMaximum;
  });
  if (aboveLimit.length) alerts.push({ severity: "AMBER", message: `${aboveLimit.length} member${aboveLimit.length === 1 ? "" : "s"} are above recommended borrowing limit.`, target: "loans" });
  const group = groupLendingStatus(0, "", asOf);
  const exposureUsed = group.maxPermittedLending ? (group.outstandingLoans / group.maxPermittedLending) * 100 : 0;
  if (exposureUsed >= 100) alerts.push({ severity: "RED", message: `Group loan exposure is at ${Math.round(exposureUsed)}% of the permitted limit.`, target: "loans" });
  else if (exposureUsed >= 80) alerts.push({ severity: "AMBER", message: `Group loan exposure is at ${Math.round(exposureUsed)}% of the permitted limit.`, target: "loans" });
  const reserveGap = group.kitCash - group.reserveAmount;
  if (reserveGap < 0) alerts.push({ severity: "RED", message: "Minimum reserve threshold is breached.", target: "loans" });
  else if (group.reserveAmount && reserveGap <= group.reserveAmount * 0.15) alerts.push({ severity: "AMBER", message: "Reserve is approaching the minimum threshold.", target: "loans" });
  if (!alerts.length) alerts.push({ severity: "GREEN", message: "Financial position is normal for the selected report month.", target: "dashboard" });
  return alerts;
}

function rangeReport(startMonth, endMonth) {
  const startDate = monthStart(startMonth);
  const endDate = monthEnd(endMonth);
  const welfare = welfareTotalsBetween(startDate, endDate);
  const openingWelfare = welfarePositionAsAt(daysAfter(startDate, -1));
  const closingWelfare = welfarePositionAsAt(endDate);
  const merryContributions = state.merryContributions.filter((entry) => entry.month >= startMonth && entry.month <= endMonth);
  const merryPayouts = state.merryPayouts.filter((entry) => entry.month >= startMonth && entry.month <= endMonth);
  const totalMerryIn = sum(merryContributions, "amount");
  const totalMerryOut = sum(merryPayouts, "amount");
  return {
    startMonth,
    endMonth,
    months: monthRange(startMonth, endMonth),
    openingWelfare,
    closingWelfare,
    welfare,
    totalMerryIn,
    totalMerryOut,
    totalIn: welfare.totalWelfareIn + totalMerryIn,
    totalOut: welfare.totalWelfareOut + totalMerryOut,
    net: welfare.netWelfare + totalMerryIn - totalMerryOut
  };
}

function merryReport(month) {
  const contributions = state.merryContributions.filter((entry) => entry.month === month);
  const payouts = state.merryPayouts.filter((entry) => entry.month === month);
  const requiredRows = merryRequiredRows(month);
  const pendingRows = requiredRows.filter((row) => row.pending > 0);
  return {
    contributions: sum(contributions, "amount"),
    payouts: sum(payouts, "amount"),
    requiredCount: requiredRows.length,
    paidCount: requiredRows.filter((row) => row.pending <= 0).length,
    pendingCount: pendingRows.length,
    pendingAmount: pendingRows.reduce((total, row) => total + row.pending, 0),
    pendingMembers: pendingRows.map((row) => row.memberId),
    pendingRows
  };
}

function merryRequiredRows(month) {
  const obligations = state.merryObligations.filter((item) => item.month === month);
  const byMember = new Map();
  obligations.forEach((item) => {
    const current = byMember.get(item.memberId) || { memberId: item.memberId, expected: 0, basis: [] };
    current.expected += Number(item.expected || MERRY_MINIMUM);
    const payout = state.merryPayouts.find((entry) => entry.id === item.payoutId);
    const priorPayout = state.merryPayouts.find((entry) => entry.id === item.priorPayoutId);
    if (item.source === "reciprocal-payout" && payout && priorPayout) {
      current.basis.push(`${memberName(payout.memberId)} gave ${money(item.expected)} when ${memberName(priorPayout.memberId)} received`);
    } else {
      current.basis.push(payout ? `Payout to ${memberName(payout.memberId)}` : "Required payout contribution");
    }
    byMember.set(item.memberId, current);
  });
  return [...byMember.values()].map((row) => {
    const paid = state.merryContributions
      .filter((entry) => entry.month === month && entry.memberId === row.memberId)
      .reduce((total, entry) => total + Number(entry.amount || 0), 0);
    return { ...row, paid, pending: Math.max(0, row.expected - paid) };
  });
}

function statementMonthOptions() {
  return [
    ["", "All months"],
    ["01", "January"],
    ["02", "February"],
    ["03", "March"],
    ["04", "April"],
    ["05", "May"],
    ["06", "June"],
    ["07", "July"],
    ["08", "August"],
    ["09", "September"],
    ["10", "October"],
    ["11", "November"],
    ["12", "December"]
  ];
}

function earliestMonthlyContributionMonth(memberId) {
  return state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "monthly")
    .map((entry) => entry.date.slice(0, 7))
    .sort()[0] || "";
}

function contributionStatusForMonth(memberId, month, asOf = today()) {
  const member = state.members.find((item) => item.id === memberId);
  const contributionStartMonth = member?.contributionStartMonth || "";
  const exitMonth = memberExitMonth(member);
  const exitedByMonth = Boolean(exitMonth && month >= exitMonth);
  const required = Boolean(member?.welfareMember)
    && Boolean(contributionStartMonth)
    && contributionStartMonth <= month
    && month <= asOf.slice(0, 7)
    && !exitedByMonth;
  const paid = state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "monthly" && inMonth(entry.date, month))
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
  if (!required) {
    const notApplicable = exitedByMonth || month < contributionStartMonth || !contributionStartMonth;
    return { month, expected: 0, paid, pending: 0, status: notApplicable ? "Not Applicable" : paid > 0 ? "Paid" : "No record" };
  }
  const pending = Math.max(0, WELFARE_MONTHLY - paid);
  const status = paid >= WELFARE_MONTHLY ? "Paid" : paid > 0 ? "Partial" : "Missed";
  return { month, expected: WELFARE_MONTHLY, paid, pending, status };
}

function memberStatementYears(memberId = "") {
  const years = new Set([currentMonth().slice(0, 4)]);
  state.members
    .filter((member) => !memberId || member.id === memberId)
    .forEach((member) => {
      if (member.joined) years.add(member.joined.slice(0, 4));
      if (member.registrationMonth) years.add(member.registrationMonth.slice(0, 4));
      if (member.contributionStartMonth) years.add(member.contributionStartMonth.slice(0, 4));
      if (memberExitMonth(member)) years.add(memberExitMonth(member).slice(0, 4));
    });
  state.welfare
    .filter((entry) => !memberId || entry.memberId === memberId)
    .forEach((entry) => years.add(entry.date.slice(0, 4)));
  state.loans
    .filter((loan) => !memberId || loan.memberId === memberId)
    .forEach((loan) => years.add(loan.issued.slice(0, 4)));
  return [...years].filter(Boolean).sort((a, b) => b.localeCompare(a));
}

function contributionRegisterYears() {
  const years = new Set([currentMonth().slice(0, 4)]);
  membersFor("welfare").forEach((member) => {
    if (member.contributionStartMonth) years.add(member.contributionStartMonth.slice(0, 4));
    if (member.registrationMonth) years.add(member.registrationMonth.slice(0, 4));
  });
  state.welfare.forEach((entry) => years.add(entry.date.slice(0, 4)));
  return [...years].filter(Boolean).sort((a, b) => b.localeCompare(a));
}

function combinedContributionStatus(statuses) {
  const applicable = statuses.filter((status) => status.expected > 0 || status.status !== "Not Applicable");
  if (!applicable.length || statuses.every((status) => status.status === "Not Applicable")) return "Not Applicable";
  if (statuses.some((status) => status.status === "Missed")) return "Missed";
  if (statuses.some((status) => status.status === "Partial")) return "Partial";
  if (statuses.some((status) => status.status === "Paid")) return "Paid";
  return "Not Applicable";
}

function allMemberContributionRegister(year = currentMonth().slice(0, 4), monthNumber = currentMonth().slice(5, 7), asOf = today()) {
  const months = monthNumber
    ? [`${year}-${monthNumber}`]
    : statementMonthOptions().slice(1).map(([value]) => `${year}-${value}`).filter((month) => month <= asOf.slice(0, 7));
  const selectedMonth = monthNumber ? `${year}-${monthNumber}` : "";
  const rows = membersFor("welfare").map((member) => {
    const statuses = months.map((month) => contributionStatusForMonth(member.id, month, asOf));
    const expected = statuses.reduce((total, status) => total + status.expected, 0);
    const paid = statuses.reduce((total, status) => total + status.paid, 0);
    const deficit = statuses.reduce((total, status) => total + status.pending, 0);
    return {
      memberId: member.id,
      memberName: member.name,
      registration: member.registered ? "Registered" : "Not Registered",
      registrationMonth: member.registrationMonth || "",
      expected,
      paid,
      deficit,
      status: combinedContributionStatus(statuses)
    };
  }).sort((a, b) => a.memberName.localeCompare(b.memberName));
  const totals = rows.reduce((sum, row) => {
    sum.expected += row.expected;
    sum.paid += row.paid;
    sum.deficit += row.deficit;
    if (row.status === "Paid") sum.paidMembers += 1;
    if (row.status === "Partial") sum.partialMembers += 1;
    if (row.status === "Missed") sum.missedMembers += 1;
    return sum;
  }, { expected: 0, paid: 0, deficit: 0, paidMembers: 0, partialMembers: 0, missedMembers: 0 });
  return { year, month: selectedMonth, monthNumber, months, rows, totals };
}

function allMemberContributionMonthMatrix(year = currentMonth().slice(0, 4), asOf = today()) {
  const months = statementMonthOptions().slice(1).map(([monthNumber]) => `${year}-${monthNumber}`).filter((month) => month <= asOf.slice(0, 7));
  const rows = membersFor("welfare").map((member) => ({
    memberId: member.id,
    memberName: member.name,
    months: months.map((month) => contributionStatusForMonth(member.id, month, asOf))
  })).sort((a, b) => a.memberName.localeCompare(b.memberName));
  return { year, months, rows };
}

function memberContributionStatement(memberId, filters = {}, asOf = today()) {
  const member = state.members.find((item) => item.id === memberId);
  if (!member) {
    return {
      member: null,
      summary: {},
      register: [],
      filteredRegister: [],
      calendar: [],
      filterTotals: { amount: 0, transactions: 0, label: "No member selected" }
    };
  }
  normalizeMember(member);
  const contributionStartMonth = member.contributionStartMonth || "";
  const asOfMonth = asOf.slice(0, 7);
  const requiredMonths = contributionRequiredMonths(member, asOf);
  const monthStatuses = requiredMonths.map((month) => contributionStatusForMonth(memberId, month, asOf));
  const registrationPaid = state.welfare
    .filter((entry) => entry.memberId === memberId && entry.type === "registration")
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
  const registrationDeficit = member.registered ? Math.max(0, WELFARE_REGISTRATION - registrationPaid) : 0;
  const contributionDeficit = monthStatuses.reduce((total, row) => total + row.pending, registrationDeficit);
  const memberLoans = state.loans.filter((loan) => loan.memberId === memberId && loan.issued <= asOf);
  const loanRows = memberLoans.map((loan) => ({ loan, computed: loanComputed(loan, asOf) }));
  const loanIds = new Set(memberLoans.map((loan) => loan.id));
  const memberPayments = state.loanPayments.filter((payment) => loanIds.has(payment.loanId) && payment.date <= asOf);
  const costSummary = transactionCostSummary(asOf, memberId);
  const contractLoanBalance = loanRows.reduce((total, row) => total + row.computed.totalPending, 0);
  const adjustedLoans = adjustedLoanBalancesAsAt(asOf);
  const adjustedMemberLoan = adjustedLoans.byMember.get(memberId) || { principal: 0, interest: 0, loanReduction: 0 };
  const totalLoanPending = roundCurrency(adjustedMemberLoan.principal + adjustedMemberLoan.interest);
  const exitAdjustment = exitFinancialAdjustment(member, asOf);
  const register = state.welfare
    .filter((entry) => entry.memberId === memberId)
    .map((entry) => {
      const month = entry.date.slice(0, 7);
      const monthlyStatus = entry.type === "monthly" ? contributionStatusForMonth(memberId, month, asOf).status : "Recorded";
      return {
        id: entry.id,
        date: entry.date,
        month,
        description: labelFor(entry.type),
        amount: Number(entry.amount || 0),
        reference: entry.note || entry.id,
        status: monthlyStatus,
        type: entry.type
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const filteredRegister = register.filter((entry) => {
    if (filters.year && entry.month.slice(0, 4) !== filters.year) return false;
    if (filters.month && entry.month.slice(5, 7) !== filters.month) return false;
    return true;
  });
  const calendarYear = filters.year || asOf.slice(0, 4);
  const calendar = statementMonthOptions().slice(1).map(([monthNumber]) => contributionStatusForMonth(memberId, `${calendarYear}-${monthNumber}`, asOf));
  const filterLabel = filters.year && filters.month
    ? monthName(`${filters.year}-${filters.month}`)
    : filters.year
      ? filters.year
      : filters.month
        ? statementMonthOptions().find(([value]) => value === filters.month)?.[1] || "Selected month"
        : "All contributions";
  return {
    member,
    summary: {
      totalWelfareContributions: register.reduce((total, entry) => total + entry.amount, 0),
      monthsContributed: monthStatuses.filter((row) => row.status === "Paid").length,
      missedMonths: monthStatuses.filter((row) => row.status === "Missed").length,
      partialMonths: monthStatuses.filter((row) => row.status === "Partial").length,
      currentLoanBalance: totalLoanPending,
      contractLoanBalance,
      exitLoanSetoff: exitAdjustment.loanSetoff,
      exitWriteOff: exitAdjustment.writeOff,
      exitLoanReduction: adjustedMemberLoan.loanReduction || 0,
      exitCashPayout: exitAdjustment.cashPayout,
      pendingExitCashPayout: exitAdjustment.pendingCashPayout,
      exitSettlementDate: exitAdjustment.settlementDate,
      totalLoansReceived: memberLoans.reduce((total, loan) => total + Number(loan.principal || 0), 0),
      totalPrincipalRepaid: memberPayments.reduce((total, payment) => total + Number(payment.principalPaid || 0), 0),
      totalInterestPaid: memberPayments.reduce((total, payment) => total + Number(payment.interestPaid || 0), 0),
      currentOutstandingObligations: totalLoanPending + costSummary.pending + contributionDeficit,
      pendingTransactionCosts: costSummary.pending,
      contributionDeficit,
      requiredMonths: requiredMonths.length,
      registered: Boolean(member.registered),
      registrationMonth: member.registrationMonth || "",
      contributionStartMonth,
      membershipStatus: membershipStatus(member),
      exit: memberExitRecord(member)
    },
    register,
    filteredRegister,
    calendar,
    filterTotals: {
      amount: filteredRegister.reduce((total, entry) => total + entry.amount, 0),
      transactions: filteredRegister.length,
      label: filterLabel
    }
  };
}

function memberMerryOutstanding(memberId, asOf = today()) {
  const asOfMonth = asOf.slice(0, 7);
  const months = [...new Set((state.merryObligations || [])
    .filter((entry) => entry.memberId === memberId && entry.month <= asOfMonth)
    .map((entry) => entry.month))];
  const rows = months.map((month) => merryRequiredRows(month).find((row) => row.memberId === memberId)).filter(Boolean);
  return {
    rows,
    expected: rows.reduce((total, row) => total + row.expected, 0),
    paid: rows.reduce((total, row) => total + row.paid, 0),
    pending: rows.reduce((total, row) => total + row.pending, 0)
  };
}

function memberExitContributionDeficit(member, asOf = today(), effectiveExitMonth = memberExitMonth(member)) {
  const monthlyDeficit = contributionRequiredMonths(member, asOf, effectiveExitMonth).reduce((total, month) => {
    const paid = state.welfare
      .filter((entry) => entry.memberId === member.id && entry.type === "monthly" && inMonth(entry.date, month))
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    return total + Math.max(0, WELFARE_MONTHLY - paid);
  }, 0);
  const registrationPaid = state.welfare
    .filter((entry) => entry.memberId === member.id && entry.type === "registration")
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
  const registrationDeficit = member.registered ? Math.max(0, WELFARE_REGISTRATION - registrationPaid) : 0;
  return registrationDeficit + monthlyDeficit;
}

function memberExitSettlement(memberId, asOf = today(), proposedEffectiveExitMonth = "", options = {}) {
  const statement = memberContributionStatement(memberId, {}, asOf);
  if (!statement.member) return null;
  const existingExit = statement.member.exit || {};
  const finalMonth = options.finalContributionMonth || finalContributionMonth(statement.member, proposedEffectiveExitMonth, asOf);
  const effectiveMonth = proposedEffectiveExitMonth || effectiveExitMonth(finalMonth);
  const policy = options.policy || existingExit.policy || state.settings?.memberExitRefundPolicy || "no-refund";
  const contributionDeficit = memberExitContributionDeficit(statement.member, asOf, effectiveMonth);
  const loanBalance = statement.summary.contractLoanBalance ?? statement.summary.currentLoanBalance ?? 0;
  const monthlyContributions = refundableMonthlyContributions(memberId, finalMonth);
  const registrationPayment = recordedRegistrationPayment(memberId, finalMonth);
  const registrationReturnEligible = exitPolicyReturnsRegistration(policy) ? registrationPayment : 0;
  const returnEligible = exitPolicyReturnsMonthlyContributions(policy)
    ? monthlyContributions + registrationReturnEligible
    : 0;
  const requestedReturn = options.contributionReturnAmount
    ?? existingExit.contributionReturnAmount
    ?? returnEligible;
  const contributionReturnAmount = roundCurrency(Math.max(0, Math.min(returnEligible, Number(requestedReturn || 0))));
  const monthlyContributionReturnAmount = Math.min(monthlyContributions, contributionReturnAmount);
  const registrationReturnAmount = roundCurrency(Math.max(0, contributionReturnAmount - monthlyContributionReturnAmount));
  const interestSharePolicy = options.interestSharePolicy
    || existingExit.interestSharePolicy
    || state.settings?.memberExitInterestSharePolicy
    || "none";
  const interestShareCutoff = options.interestShareCutoff
    || existingExit.interestShareCutoff
    || state.settings?.memberExitInterestShareCutoff
    || "final-contribution-month";
  const interestDetails = exitInterestShare(
    memberId,
    finalMonth,
    interestSharePolicy,
    options.interestShareDivisor ?? existingExit.interestShareDivisor ?? welfareMemberCountForExit(finalMonth),
    asOf,
    interestShareCutoff
  );
  const interestReturnAmount = interestDetails.amount;
  const totalExitBenefit = roundCurrency(contributionReturnAmount + interestReturnAmount);
  const loanSetoff = exitPolicyUsesDebtSetoff(policy)
    ? roundCurrency(Math.min(totalExitBenefit, loanBalance))
    : 0;
  const monthlyContributionSetoff = roundCurrency(Math.min(monthlyContributionReturnAmount, loanSetoff));
  const registrationSetoff = roundCurrency(Math.min(registrationReturnAmount, Math.max(0, loanSetoff - monthlyContributionSetoff)));
  const contributionSetoff = roundCurrency(monthlyContributionSetoff + registrationSetoff);
  const interestSetoff = roundCurrency(Math.max(0, loanSetoff - contributionSetoff));
  const cashPayout = roundCurrency(totalExitBenefit - loanSetoff);
  const defaultedLoans = state.loans
    .filter((loan) => loan.memberId === memberId && loan.issued <= asOf)
    .map((loan) => ({ loan, status: loanDefaultStatus(loan, asOf), computed: loanComputed(loan, asOf) }))
    .filter((row) => row.status.defaulted && row.computed.totalPending > 0);
  const defaultDisposition = options.defaultDisposition || existingExit.defaultDisposition || "Not declared";
  const groupDeclaredDefault = defaultDisposition.startsWith("Defaulted -") && loanBalance > 0;
  const automaticDefaultedLoanBalance = defaultedLoans.reduce((total, row) => total + row.computed.totalPending, 0);
  const defaultedLoanBalance = automaticDefaultedLoanBalance || (groupDeclaredDefault ? loanBalance : 0);
  const defaultedLoanCount = defaultedLoans.length || (groupDeclaredDefault ? 1 : 0);
  const requestedWriteOff = options.writeOffAmount ?? existingExit.writeOffAmount ?? 0;
  const writeOffAmount = defaultDisposition.includes("write-off")
    ? roundCurrency(Math.max(0, Math.min(Math.max(0, loanBalance - loanSetoff), Number(requestedWriteOff || 0))))
    : 0;
  const pendingRecoveryBeforeWriteOff = roundCurrency(Math.max(0, loanBalance - loanSetoff));
  const recoverableLoanBalance = roundCurrency(Math.max(0, loanBalance - loanSetoff - writeOffAmount));
  return {
    member: statement.member,
    asOf,
    finalContributionMonth: finalMonth,
    effectiveExitMonth: effectiveMonth,
    settlementDate: options.settlementDate || existingExit.settlementDate || "",
    cashPayoutStatus: options.cashPayoutStatus || existingExit.cashPayoutStatus || "not-paid",
    policy,
    contributionDeficit,
    loanBalance,
    monthlyContributions,
    registrationPayment,
    contributionReturnEligible: returnEligible,
    registrationReturnEligible,
    contributionReturnAmount,
    monthlyContributionReturnAmount,
    interestSharePolicy,
    interestShareCutoff,
    interestShareAsOf: interestDetails.interestAsOf,
    individualInterestPaid: interestDetails.interestPaid,
    interestShareDivisor: interestDetails.divisor,
    interestReturnAmount,
    registrationReturnAmount,
    totalExitBenefit,
    loanSetoff,
    monthlyContributionSetoff,
    registrationSetoff,
    contributionSetoff,
    interestSetoff,
    cashPayout,
    defaultedLoanCount,
    defaultedLoanBalance,
    groupDeclaredDefault,
    defaultDisposition,
    pendingRecoveryBeforeWriteOff,
    writeOffAmount,
    recoverableLoanBalance,
    totalOutstanding: loanBalance,
    refundPolicy: exitPolicyDetails(policy),
    excludedItems: "Merry-go and transaction costs are handled separately and are not part of this welfare exit settlement."
  };
}

function sum(items, key) {
  return items.reduce((total, item) => total + Number(item[key] || 0), 0);
}

function numberOr(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function render() {
  renderAuth();
  if (!authStatus.authenticated) {
    if (window.lucide) lucide.createIcons();
    return;
  }
  normalizeState();
  const month = qs("#reportMonth").value || currentMonth();
  hydrateMemberSelects();
  renderMembers();
  renderExitManagement();
  renderAllContributionRegister(month);
  renderMemberExitPolicy();
  renderMemberStatement();
  renderWelfare();
  renderLoans();
  renderFees();
  renderMerry();
  renderReports(month);
  renderRangeReport();
  renderDashboard(month);
  renderMonthChecklist(month);
  renderBackup();
  renderConstitution();
  renderWelfareDetail(month);
  renderMerryOrder(month);
  renderLoanReserve();
  if (window.lucide) lucide.createIcons();
}

function hydrateMemberSelects() {
  const groups = new Map([
    ["#welfareForm select[name='memberId']", "welfare"],
    ["#loanForm select[name='memberId']", "welfare"],
    ["#transactionCostForm select[name='memberId']", "all"],
    ["#merryContributionForm select[name='memberId']", "merry"],
    ["#merryPayoutForm select[name='memberId']", "merry"]
  ]);
  groups.forEach((group, selector) => {
    const select = qs(selector);
    if (!select) return;
    const existing = select.value;
    select.innerHTML = memberOptions(existing, group);
  });
}

function renderAuth() {
  document.body.classList.toggle("locked", !authStatus.authenticated);
  const setupMode = !authStatus.configured;
  qs("#authModeText").textContent = setupMode ? "Create local login" : "Login to local records";
  qs("#authSubmit span").textContent = setupMode ? "Create login" : "Login";
  qs("#confirmPasswordLabel").hidden = !setupMode;
  qs("#authForm input[name='confirmPassword']").required = setupMode;
}

function renderMembers() {
  const search = (qs("#memberSearch")?.value || "").trim().toLowerCase();
  const showArchived = Boolean(state.settings?.showArchivedMembers);
  const activeCount = state.members.filter((member) => member.active !== false).length;
  const exitedCount = state.members.filter((member) => membershipStatus(member) === "Exited").length;
  const archivedCount = state.members.filter((member) => membershipStatus(member) === "Archived").length;
  const rows = state.members
    .filter((member) => showArchived || member.active !== false || Boolean(memberExitRecord(member)))
    .filter((member) => [member.name, member.phone, member.joined, member.registrationMonth, member.contributionStartMonth, memberGroups(member)].join(" ").toLowerCase().includes(search));
  qs("#memberCount").textContent = `${activeCount} active${exitedCount ? `, ${exitedCount} exited` : ""}${archivedCount ? `, ${archivedCount} archived` : ""}`;
  if (qs("#showArchivedMembers")) qs("#showArchivedMembers").checked = showArchived;
  renderMembersListToggle();
  qs("#membersTable").innerHTML = rows.length ? rows.map((member) => `
    <tr>
      <td>${escapeHtml(member.name)}</td>
      <td>${escapeHtml(member.phone || "-")}</td>
      <td>${member.joined}</td>
      <td>${memberGroups(member)}</td>
      <td>${member.registered ? pill("Registered") : pill("Not Registered", "warn")}<br><small>${member.registrationMonth ? monthName(member.registrationMonth) : "No registration month"}</small><br>${memberExitRecord(member) ? pill(`Exited ${monthName(memberExitMonth(member))}`, "danger") : member.active === false ? pill("Archived", "warn") : ""}</td>
      <td>${member.contributionStartMonth ? monthName(member.contributionStartMonth) : "-"}</td>
      <td class="row-actions">
        <button class="mini-button" data-open-member-statement="${member.id}" type="button"><i data-lucide="file-text"></i><span>Statement</span></button>
        <button class="mini-button" data-edit-member="${member.id}" type="button"><i data-lucide="pencil"></i><span>Edit</span></button>
        ${memberExitRecord(member)
          ? `<button class="mini-button" data-open-member-exit="${member.id}" type="button"><i data-lucide="log-out"></i><span>Review exit</span></button>`
          : member.active === false
          ? `<button class="mini-button" data-restore-member="${member.id}" type="button"><i data-lucide="archive-restore"></i><span>Restore</span></button>`
          : `<button class="mini-button" data-open-member-exit="${member.id}" type="button"><i data-lucide="log-out"></i><span>Exit</span></button><button class="mini-button danger-button" data-archive-member="${member.id}" type="button"><i data-lucide="archive"></i><span>Archive</span></button>`}
      </td>
    </tr>
  `).join("") : emptyRow("No members found", 7);
}

function renderExitManagement() {
  const table = qs("#exitedMembersTable");
  const metrics = qs("#exitManagementMetrics");
  if (!table || !metrics) return;
  const asOf = statementAsOf();
  const rows = state.members
    .filter((member) => Boolean(memberExitRecord(member)))
    .map((member) => ({ member, exit: memberExitRecord(member), recovery: memberExitRecovery(member.id, asOf) }))
    .sort((a, b) => String(b.exit.effectiveMonth || "").localeCompare(String(a.exit.effectiveMonth || "")) || a.member.name.localeCompare(b.member.name));
  const pending = rows.filter(({ recovery }) => recovery.remaining > 0).length;
  const defaults = rows.filter(({ recovery }) => recovery.label === "Defaulted").length;
  const writtenOff = rows.filter(({ recovery }) => recovery.writtenOff > 0).reduce((total, { recovery }) => total + recovery.writtenOff, 0);
  const recoverable = rows.reduce((total, { recovery }) => total + recovery.remaining, 0);
  metrics.innerHTML = [
    metricText("Exited members", rows.length.toLocaleString("en-KE"), "Historical members with exit records"),
    metric("Recoverable exit debt", recoverable, `${pending} member${pending === 1 ? "" : "s"} still require recovery`, pending ? "danger" : ""),
    metric("Approved write-offs", writtenOff, "Removed from active receivables"),
    metricText("Defaulted exits", defaults.toLocaleString("en-KE"), "Formally declared recovery defaults", defaults ? "danger" : "")
  ].join("");
  table.innerHTML = rows.length ? rows.map(({ member, exit, recovery }) => `
    <tr>
      <td>${escapeHtml(member.name)}<br><small>${escapeHtml(member.phone || "No phone")}</small></td>
      <td>${exit.effectiveMonth ? monthName(exit.effectiveMonth) : "-"}<br><small>Final contribution: ${exit.finalContributionMonth ? monthName(exit.finalContributionMonth) : "-"}</small></td>
      <td>${escapeHtml(exit.settlementDate || "Not applied")}<br><small>${escapeHtml(exit.approvedBy || "Approval not recorded")}</small></td>
      <td class="num">${money(recovery.contractBalance)}</td>
      <td class="num">${money(recovery.recoveredBySetoff)}</td>
      <td class="num">${money(recovery.writtenOff)}</td>
      <td class="num">${money(recovery.remaining)}</td>
      <td>${recoveryStatusPill(recovery)}<br><small>${escapeHtml(exit.defaultDisposition || "Not declared")}${exit.writeOffReason ? ` · ${escapeHtml(exit.writeOffReason)}` : ""}</small></td>
      <td class="row-actions">
        <button class="mini-button" data-open-member-exit="${member.id}" type="button"><i data-lucide="file-pen-line"></i><span>Review</span></button>
        ${recovery.remaining > 0 ? `<button class="mini-button" data-record-exit-recovery="${member.id}" type="button"><i data-lucide="badge-dollar-sign"></i><span>Recovery payment</span></button>` : ""}
        <button class="mini-button" data-open-member-statement="${member.id}" type="button"><i data-lucide="file-text"></i><span>History</span></button>
      </td>
    </tr>
  `).join("") : emptyRow("No exited members have been recorded", 9);
}

function renderMemberExitPolicyHint(policy = state.settings?.memberExitRefundPolicy) {
  const hint = qs("#memberExitPolicyHint");
  if (!hint) return;
  const details = exitPolicyDetails(policy);
  const interest = exitInterestSharePolicyDetails(state.settings?.memberExitInterestSharePolicy);
  const cutoff = exitInterestCutoffDetails(state.settings?.memberExitInterestShareCutoff);
  hint.innerHTML = `<strong>${escapeHtml(details.label)}</strong><br>${escapeHtml(details.detail)}<br><br><strong>${escapeHtml(interest.label)}</strong><br>${escapeHtml(interest.detail)}<br><br><strong>${escapeHtml(cutoff.label)}</strong><br>${escapeHtml(cutoff.detail)}`;
}

function renderMemberExitPolicy() {
  const form = qs("#memberExitPolicyForm");
  if (!form) return;
  form.elements.memberExitRefundPolicy.value = state.settings.memberExitRefundPolicy || "no-refund";
  form.elements.memberExitNoticeMonths.value = Number(state.settings.memberExitNoticeMonths || 0);
  form.elements.memberExitInterestSharePolicy.value = state.settings.memberExitInterestSharePolicy || "none";
  form.elements.memberExitInterestShareCutoff.value = state.settings.memberExitInterestShareCutoff || "final-contribution-month";
  form.elements.memberExitApproval.value = state.settings.memberExitApproval || "Administrator approval";
  form.elements.memberExitClause.value = state.settings.memberExitClause || "";
  renderMemberExitPolicyHint(form.elements.memberExitRefundPolicy.value);
}

function renderMembersListToggle() {
  const collapsed = Boolean(state.settings?.membersListCollapsed);
  const body = qs("#membersListBody");
  const button = qs("#toggleMembersList");
  if (!body || !button) return;
  body.hidden = collapsed;
  button.setAttribute("aria-expanded", String(!collapsed));
  button.querySelector("span").textContent = collapsed ? "Show list" : "Hide list";
  const icon = button.querySelector("i");
  if (icon) icon.setAttribute("data-lucide", collapsed ? "chevrons-down" : "chevrons-up");
}

async function setMembersListCollapsed(collapsed) {
  state.settings.membersListCollapsed = collapsed;
  await saveState();
  renderMembers();
  if (window.lucide) lucide.createIcons();
}

function renderAllContributionRegister(reportMonth = currentMonth()) {
  if (!qs("#allContributionPanel")) return;
  const yearSelect = qs("#allContributionYear");
  const monthSelect = qs("#allContributionMonth");
  const years = contributionRegisterYears();
  const existingYear = yearSelect.value || reportMonth.slice(0, 4);
  const selectedYear = years.includes(existingYear) ? existingYear : (years[0] || reportMonth.slice(0, 4));
  yearSelect.innerHTML = years.map((year) => `<option value="${year}" ${year === selectedYear ? "selected" : ""}>${year}</option>`).join("");
  const existingMonth = monthSelect.value || reportMonth.slice(5, 7);
  monthSelect.innerHTML = statementMonthOptions().map(([value, label]) => `<option value="${value}" ${value === existingMonth ? "selected" : ""}>${label}</option>`).join("");
  const asOf = existingMonth ? monthEnd(`${selectedYear}-${existingMonth}`) : monthEnd(`${selectedYear}-12`);
  const register = allMemberContributionRegister(selectedYear, existingMonth, asOf);
  const matrix = allMemberContributionMonthMatrix(selectedYear, monthEnd(`${selectedYear}-12`));
  const label = register.month ? monthName(register.month) : `${selectedYear} all months`;
  qs("#allContributionLabel").textContent = `${label} contribution status`;
  qs("#allContributionTotals").innerHTML = `
    <strong>${label}</strong>
    <span>Expected: ${money(register.totals.expected)}</span>
    <span>Paid: ${money(register.totals.paid)}</span>
    <span>Total deficit: ${money(register.totals.deficit)}</span>
    <span>Paid members: ${register.totals.paidMembers.toLocaleString("en-KE")}</span>
    <span>Partial: ${register.totals.partialMembers.toLocaleString("en-KE")}</span>
    <span>Missed: ${register.totals.missedMembers.toLocaleString("en-KE")}</span>
  `;
  qs("#allContributionTable").innerHTML = register.rows.length ? register.rows.map((row) => `
    <tr class="clickable-row" data-open-member-statement="${row.memberId}">
      <td>${escapeHtml(row.memberName)}</td>
      <td>${escapeHtml(row.registration)}<br><small>${row.registrationMonth ? monthName(row.registrationMonth) : "-"}</small></td>
      <td class="num">${money(row.expected)}</td>
      <td class="num">${money(row.paid)}</td>
      <td class="num">${money(row.deficit)}</td>
      <td>${contributionStatusPill(row.status)}</td>
    </tr>
  `).join("") : emptyRow("No active welfare members", 6);
  const grid = qs("#contributionYearGrid");
  const gridToggle = qs("#toggleContributionYearGrid");
  if (grid && gridToggle) {
    grid.hidden = !contributionYearGridVisible;
    gridToggle.setAttribute("aria-expanded", String(contributionYearGridVisible));
    gridToggle.querySelector("span").textContent = contributionYearGridVisible ? "Hide year grid" : "Show year grid";
  }
  qs("#allContributionMonthsHead").innerHTML = `<tr><th>Member</th>${matrix.months.map((month) => `<th>${monthName(month).slice(0, 3)}</th>`).join("")}</tr>`;
  qs("#allContributionMonthsTable").innerHTML = matrix.rows.length ? matrix.rows.map((row) => `
    <tr class="clickable-row" data-open-member-statement="${row.memberId}">
      <td><span class="member-initials" title="${escapeHtml(row.memberName)}">${escapeHtml(memberInitials(row.memberName))}</span></td>
      ${row.months.map((item) => `<td>${compactContributionMark(item.status)}</td>`).join("")}
    </tr>
  `).join("") : emptyRow("No active welfare members", matrix.months.length + 1);
}

function renderMemberStatement() {
  const panel = qs("#memberStatementPanel");
  if (!panel) return;
  const memberSelect = qs("#statementMemberSelect");
  const yearFilter = qs("#statementYearFilter");
  const monthFilter = qs("#statementMonthFilter");
  const selectedMember = memberSelect.value || state.members.find((member) => member.active !== false)?.id || state.members[0]?.id || "";
  memberSelect.innerHTML = state.members.length
    ? state.members
      .filter((member) => member.active !== false || member.id === selectedMember || Boolean(memberExitRecord(member)))
      .map((member) => `<option value="${member.id}" ${member.id === selectedMember ? "selected" : ""}>${escapeHtml(member.name)}</option>`)
      .join("")
    : `<option value="">No members yet</option>`;
  const years = memberStatementYears(selectedMember);
  const existingYear = yearFilter.value;
  yearFilter.innerHTML = `<option value="">All years</option>${years.map((year) => `<option value="${year}" ${year === existingYear ? "selected" : ""}>${year}</option>`).join("")}`;
  if (existingYear && years.includes(existingYear)) yearFilter.value = existingYear;
  monthFilter.innerHTML = statementMonthOptions().map(([value, label]) => `<option value="${value}" ${value === monthFilter.value ? "selected" : ""}>${label}</option>`).join("");
  const statement = memberContributionStatement(selectedMember, { year: yearFilter.value, month: monthFilter.value }, statementAsOf());
  qs("#memberStatementSubtitle").textContent = statement.member
    ? `${statement.member.name} contribution register and balances`
    : "Choose a member to view a statement";
  renderMemberStatementSummary(statement);
  renderMemberStatementCalendar(statement);
  renderMemberStatementLedger(statement);
}

function renderMemberStatementSummary(statement) {
  if (!statement.member) {
    qs("#memberStatementMetrics").innerHTML = metric("No member", 0, "Add a member first");
    qs("#memberProfileSummary").innerHTML = "";
    qs("#memberStatementFilterTotal").textContent = "";
    return;
  }
  const summary = statement.summary;
  const contributionState = summary.totalWelfareContributions <= 0
    ? "This member has not contributed yet"
    : summary.partialMonths > 0
      ? `${summary.partialMonths} partial month${summary.partialMonths === 1 ? "" : "s"}`
      : summary.missedMonths > 0
        ? `${summary.missedMonths} missed month${summary.missedMonths === 1 ? "" : "s"}`
        : "Required months paid";
  qs("#memberStatementMetrics").innerHTML = [
    metric("Total welfare contributions", summary.totalWelfareContributions, contributionState),
    metric("Months contributed", summary.monthsContributed.toLocaleString("en-KE"), `${summary.requiredMonths} required months checked`),
    metric("Missed months", summary.missedMonths.toLocaleString("en-KE"), "Required monthly contribution with no payment", summary.missedMonths ? "danger" : ""),
    metric("Partial months", summary.partialMonths.toLocaleString("en-KE"), "Some payment, below monthly amount", summary.partialMonths ? "danger" : ""),
    metric("Current loan balance", summary.currentLoanBalance, summary.exitLoanReduction ? `Contract ${money(summary.contractLoanBalance)} less exit settlement ${money(summary.exitLoanReduction)}` : "Principal plus interest still pending"),
    metric("Total loans received", summary.totalLoansReceived, "Principal issued to this member"),
    metric("Principal repaid", summary.totalPrincipalRepaid, "Loan principal payments"),
    metric("Interest paid", summary.totalInterestPaid, "Interest payments received"),
    metric("Outstanding obligations", summary.currentOutstandingObligations, `Loans, costs, and contribution gaps`)
  ].join("");
  const exit = summary.exit;
  qs("#memberProfileSummary").innerHTML = `
    <div>
      <span>Registration</span>
      <strong>${summary.registered ? "Registered" : "Not Registered"}</strong>
      <small>${summary.registrationMonth ? `Registration month: ${monthName(summary.registrationMonth)}` : "No registration month"}</small>
    </div>
    <div>
      <span>Contribution</span>
      <strong>Start month: ${summary.contributionStartMonth ? monthName(summary.contributionStartMonth) : "Not set"}</strong>
      <label class="statement-start-month">Edit start month<input id="statementContributionStartMonth" type="month" value="${escapeHtml(summary.contributionStartMonth || "")}" /></label>
      <button class="mini-button" type="button" data-save-contribution-start="${statement.member.id}"><i data-lucide="save"></i><span>Save start month</span></button>
      <small>Months before this are Not Applicable</small>
    </div>
    <div>
      <span>Membership</span>
      <strong>${escapeHtml(summary.membershipStatus)}</strong>
      <small>${exit ? `Final contribution: ${exit.finalContributionMonth ? monthName(exit.finalContributionMonth) : monthName(addMonths(exit.effectiveMonth, -1))}. Exit begins ${monthName(exit.effectiveMonth)}.` : "Active members are expected to contribute from their start month."}</small>
      ${exit ? `<small>${summary.exitSettlementDate ? `Settlement applied from ${escapeHtml(summary.exitSettlementDate)}: set-off ${money(summary.exitLoanSetoff)}, write-off ${money(summary.exitWriteOff)}${summary.exitCashPayout ? `, cash paid ${money(summary.exitCashPayout)}` : summary.pendingExitCashPayout ? `, cash payment pending ${money(summary.pendingExitCashPayout)}` : ""}.` : "Settlement has not yet been applied to welfare totals. Review and save the exit record."}</small>` : ""}
      ${exit?.defaultDisposition && exit.defaultDisposition !== "Not declared" && exit.defaultDisposition !== "Not applicable" ? `<small>Recovery: ${escapeHtml(exit.defaultDisposition)}${Number.isFinite(Number(exit.recoverableLoanBalance)) ? `; recorded recoverable balance ${money(exit.recoverableLoanBalance)}` : ""}.</small>` : ""}
      <button class="mini-button" type="button" data-open-member-exit="${statement.member.id}"><i data-lucide="log-out"></i><span>${exit ? "Review exit" : "Record exit"}</span></button>
    </div>
  `;
  qs("#memberStatementFilterTotal").innerHTML = `
    <strong>${escapeHtml(statement.filterTotals.label)}</strong>
    <span>Contributions: ${money(statement.filterTotals.amount)}</span>
    <span>Transactions: ${statement.filterTotals.transactions.toLocaleString("en-KE")}</span>
  `;
}

function renderMemberStatementCalendar(statement) {
  qs("#memberStatementCalendar").innerHTML = statement.calendar.length ? statement.calendar.map((row) => {
    const tone = row.status === "Paid" ? "paid" : row.status === "Partial" ? "partial" : row.status === "Missed" ? "missed" : row.status === "Not Applicable" ? "na" : "none";
    const afterExit = memberExitMonth(statement.member) && row.month >= memberExitMonth(statement.member);
    return `
      <div class="month-status ${tone}">
        <strong>${monthName(row.month).split(" ")[0]}</strong>
        <span>${row.status}</span>
        <small>${row.status === "Not Applicable" ? afterExit ? "After exit" : "Before start" : row.expected ? `${money(row.paid)} / ${money(row.expected)}` : row.paid ? money(row.paid) : "No record"}</small>
      </div>
    `;
  }).join("") : "";
}

function renderMemberStatementLedger(statement) {
  qs("#memberStatementTable").innerHTML = statement.filteredRegister.length ? statement.filteredRegister.map((entry) => `
    <tr class="clickable-row" data-contribution-detail="${entry.id}">
      <td>${entry.date}</td>
      <td>${monthName(entry.month)}</td>
      <td>${escapeHtml(entry.description)}</td>
      <td class="num">${money(entry.amount)}</td>
      <td>${escapeHtml(entry.reference || "-")}</td>
      <td>${contributionStatusPill(entry.status)}</td>
    </tr>
  `).join("") : emptyRow(statement.register.length ? "No contributions match these filters" : "This member has not contributed yet", 6);
}

function statementAsOf() {
  const month = qs("#reportMonth")?.value || currentMonth();
  return monthEnd(month);
}

function memberGroups(member) {
  normalizeMember(member);
  const groups = [];
  if (member.welfareMember) groups.push(pill("Welfare"));
  if (member.merryMember) groups.push(pill("Merry-go", "info"));
  return groups.join(" ") || pill("No group", "warn");
}

function renderWelfare() {
  const filterMonth = qs("#welfareFilterMonth")?.value || "";
  const search = (qs("#welfareSearch")?.value || "").trim().toLowerCase();
  const rows = state.welfare
    .filter((entry) => !filterMonth || inMonth(entry.date, filterMonth))
    .filter((entry) => [entry.date, memberName(entry.memberId), labelFor(entry.type), entry.amount, entry.note].join(" ").toLowerCase().includes(search))
    .sort((a, b) => b.date.localeCompare(a.date));
  qs("#welfareTable").innerHTML = rows.length ? rows.map((entry) => `
    <tr>
      <td>${entry.date}</td>
      <td>${escapeHtml(memberName(entry.memberId))}</td>
      <td>${labelFor(entry.type)}</td>
      <td class="num">${money(entry.amount)}</td>
      <td class="row-actions">
        <button class="mini-button" data-edit-welfare="${entry.id}" type="button"><i data-lucide="pencil"></i><span>Edit</span></button>
        <button class="mini-button danger-button" data-delete-welfare="${entry.id}" type="button"><i data-lucide="trash-2"></i><span>Delete</span></button>
      </td>
    </tr>
  `).join("") : emptyRow(filterMonth ? `No welfare records for ${monthName(filterMonth)}` : "No welfare records yet", 5);
}

function renderLoans() {
  renderLoanPaymentOptions(qs("#loanPaymentForm select[name='loanId']").value);
  renderLoanPaymentAssist();
  renderLoanReserve();
  const filterMonth = qs("#loanFilterMonth")?.value || "";
  const search = (qs("#loanSearch")?.value || "").trim().toLowerCase();
  const loans = state.loans
    .filter((loan) => !filterMonth || inMonth(loan.issued, filterMonth))
    .filter((loan) => [memberName(loan.memberId), loanTypeMeta(loan.type).label, loan.issued, loan.due, loan.principal, loan.purpose, loan.approvalInfo, loan.note, loanRecoveryStatus(loan).label].join(" ").toLowerCase().includes(search));
  const payments = state.loanPayments
    .filter((payment) => !filterMonth || inMonth(payment.date, filterMonth))
    .filter((payment) => {
      const loan = state.loans.find((item) => item.id === payment.loanId);
      return [payment.date, payment.principalPaid, payment.interestPaid, loan ? memberName(loan.memberId) : ""].join(" ").toLowerCase().includes(search);
    });
  qs("#loanPaymentFilterLabel").textContent = filterMonth ? `Payments in ${monthName(filterMonth)}` : "Principal and interest receipts";

  qs("#loansTable").innerHTML = loans.length ? loans.map((loan) => {
    const computed = loanComputed(loan);
    const recovery = loanRecoveryStatus(loan);
    const balanceDetail = recovery.balance.loanReduction
      ? `<br><small>Exit settlement: ${recovery.balance.setoffReduction ? `set-off ${money(recovery.balance.setoffReduction)}` : ""}${recovery.balance.setoffReduction && recovery.balance.writeOffReduction ? "; " : ""}${recovery.balance.writeOffReduction ? `write-off ${money(recovery.balance.writeOffReduction)}` : ""}</small>`
      : "";
    return `
      <tr>
        <td>${escapeHtml(memberName(loan.memberId))}</td>
        <td>${escapeHtml(loanTypeMeta(loan.type).label)}<br><small>${Math.round(loanInterestRate(loan) * 1000) / 10}% interest</small></td>
        <td>${loan.issued}</td>
        <td>${loan.due}${computed.graceUntil ? `<br><small>Grace to ${computed.graceUntil}</small>` : ""}</td>
        <td class="num">${money(loan.principal)}</td>
        <td class="num">${money(computed.interest)}</td>
        <td class="num">${money(computed.transactionCost)}</td>
        <td class="num">${money(computed.paid.principal + computed.paid.interest)}</td>
        <td>${recoveryStatusPill(recovery)}<br><small>Recoverable: ${money(recovery.balance.totalPending)}</small>${balanceDetail}</td>
        <td class="row-actions">
          ${recovery.balance.totalPending > 0 ? `<button class="mini-button" data-settle-loan="${loan.id}" type="button" title="Fill the recoverable balance into the payment form"><i data-lucide="badge-check"></i><span>Settle</span></button>` : ""}
          <button class="mini-button" data-edit-loan="${loan.id}" type="button"><i data-lucide="pencil"></i><span>Edit</span></button>
          <button class="mini-button danger-button" data-delete-loan="${loan.id}" type="button"><i data-lucide="trash-2"></i><span>Delete</span></button>
        </td>
      </tr>
    `;
  }).join("") : emptyRow(filterMonth ? `No loans issued in ${monthName(filterMonth)}` : "No loans yet", 10);

  qs("#loanPaymentsTable").innerHTML = payments.length ? [...payments].sort((a, b) => b.date.localeCompare(a.date)).map((payment) => {
    const loan = state.loans.find((item) => item.id === payment.loanId);
    const label = loan ? `${memberName(loan.memberId)} - ${money(loan.principal)} issued ${loan.issued}` : "Unknown loan";
    return `
      <tr>
        <td>${payment.date}</td>
        <td>${escapeHtml(label)}</td>
        <td class="num">${money(payment.principalPaid)}</td>
        <td class="num">${money(payment.interestPaid)}</td>
        <td class="row-actions">
          <button class="mini-button" data-edit-loan-payment="${payment.id}" type="button"><i data-lucide="pencil"></i><span>Edit</span></button>
          <button class="mini-button danger-button" data-delete-loan-payment="${payment.id}" type="button"><i data-lucide="trash-2"></i><span>Delete</span></button>
        </td>
      </tr>
    `;
  }).join("") : emptyRow(filterMonth ? `No loan payments in ${monthName(filterMonth)}` : "No loan payments yet", 5);
}

function renderLoanPaymentOptions(selectedLoanId = "") {
  const options = state.loans
    .filter((loan) => adjustedLoanBalance(loan.id).totalPending > 0 || loan.id === selectedLoanId)
    .map((loan) => {
      const recovery = loanRecoveryStatus(loan);
      const suffix = recovery.balance.totalPending <= 0 ? ` - ${recovery.label.toLowerCase()}` : ` - recoverable ${money(recovery.balance.totalPending)}`;
      return `<option value="${loan.id}" ${loan.id === selectedLoanId ? "selected" : ""}>${escapeHtml(memberName(loan.memberId))} - ${money(loan.principal)} issued ${loan.issued}${suffix}</option>`;
    });
  qs("#loanPaymentForm select[name='loanId']").innerHTML = `<option value="">Choose loan</option>${options.join("")}`;
}

function renderLoanPaymentAssist() {
  const form = qs("#loanPaymentForm");
  const display = qs("#loanPaymentBalance");
  if (!form || !display) return;
  const limits = loanPaymentLimits(form.elements.loanId.value, form.elements.paymentId.value, form.elements.date.value || today());
  if (!limits) {
    display.innerHTML = `${pill("Choose loan", "info")} Select a loan to see its remaining principal and interest.`;
    return;
  }
  display.innerHTML = `Remaining principal <strong>${money(limits.principalRemaining)}</strong> | remaining interest <strong>${money(limits.interestRemaining)}</strong> | total <strong>${money(limits.totalRemaining)}</strong>${limits.exitSetoff || limits.exitWriteOff ? `<br><small>Includes exit settlement: set-off ${money(limits.exitSetoff)}, write-off ${money(limits.exitWriteOff)}.</small>` : ""}`;
}

function renderFees() {
  if (!qs("#feeTable")) return;
  const memberFilter = qs("#feeMemberFilter");
  if (memberFilter) {
    const existing = memberFilter.value;
    memberFilter.innerHTML = `<option value="">All members</option>${membersFor("all").map((member) => `<option value="${member.id}" ${member.id === existing ? "selected" : ""}>${escapeHtml(member.name)}</option>`).join("")}`;
  }
  const filterMemberId = memberFilter?.value || "";
  const filterMonth = qs("#feeFilterMonth")?.value || "";
  const search = (qs("#feeSearch")?.value || "").trim().toLowerCase();
  const costs = (state.transactionCosts || [])
    .filter((cost) => !filterMonth || inMonth(cost.date, filterMonth))
    .filter((cost) => !filterMemberId || cost.memberId === filterMemberId)
    .filter((cost) => [cost.date, memberName(cost.memberId), cost.amount, cost.category, cost.note, transactionCostComputed(cost).status].join(" ").toLowerCase().includes(search))
    .sort((a, b) => b.date.localeCompare(a.date));
  const totals = costs.reduce((sum, cost) => {
    const computed = transactionCostComputed(cost);
    sum.expected += computed.expected;
    sum.paid += computed.paid;
    sum.pending += computed.pending;
    return sum;
  }, { expected: 0, paid: 0, pending: 0 });
  qs("#feeSummaryLabel").textContent = filterMonth ? monthName(filterMonth) : "All recorded transaction costs";
  qs("#feeSummaryRows").innerHTML = summaryRows([
    ["Total transaction costs", totals.expected],
    ["Paid costs", totals.paid],
    ["Cleared with settled loans", totals.administrativeCleared],
    ["Pending from members", totals.pending]
  ]);
  qs("#feeTable").innerHTML = costs.length ? costs.map((cost) => {
    const computed = transactionCostComputed(cost);
    return `
      <tr>
        <td>${cost.date}</td>
        <td>${escapeHtml(memberName(cost.memberId))}</td>
        <td>${escapeHtml(cost.category || "Transaction cost")}<br><small>${escapeHtml(cost.note || "")}</small></td>
        <td class="num">${money(computed.expected)}</td>
        <td class="num">${money(computed.paid)}</td>
        <td class="num">${money(computed.pending)}</td>
        <td>${computed.pending > 0 ? pill("Pending", "warn") : computed.clearedWithLoan ? pill("Cleared with loan", "info") : pill("Paid")}</td>
        <td class="row-actions">
          ${computed.clearedWithLoan ? "" : `<button class="mini-button" data-toggle-cost="${cost.id}" type="button"><i data-lucide="${computed.pending > 0 ? "check" : "clock"}"></i><span>${computed.pending > 0 ? "Paid" : "Pending"}</span></button>`}
          <button class="mini-button" data-edit-cost="${cost.id}" type="button"><i data-lucide="pencil"></i><span>Edit</span></button>
          <button class="mini-button danger-button" data-delete-cost="${cost.id}" type="button"><i data-lucide="trash-2"></i><span>Delete</span></button>
        </td>
      </tr>
    `;
  }).join("") : emptyRow(filterMonth ? `No transaction costs for ${monthName(filterMonth)}` : "No transaction costs recorded", 8);
  const byMember = new Map();
  (state.transactionCosts || [])
    .filter((cost) => !filterMonth || inMonth(cost.date, filterMonth))
    .filter((cost) => !filterMemberId || cost.memberId === filterMemberId)
    .forEach((cost) => {
      const computed = transactionCostComputed(cost);
      const row = byMember.get(cost.memberId) || { memberId: cost.memberId, expected: 0, paid: 0, pending: 0 };
      row.expected += computed.expected;
      row.paid += computed.paid;
      row.pending += computed.pending;
      byMember.set(cost.memberId, row);
    });
  const memberRows = [...byMember.values()].sort((a, b) => memberName(a.memberId).localeCompare(memberName(b.memberId)));
  qs("#feePaymentsTable").innerHTML = memberRows.length ? memberRows.map((row) => `
    <tr>
      <td>${escapeHtml(memberName(row.memberId))}</td>
      <td class="num">${money(row.expected)}</td>
      <td class="num">${money(row.paid)}</td>
      <td class="num">${money(row.pending)}</td>
      <td>${row.pending > 0 ? pill("Pending", "warn") : pill("Paid")}</td>
      <td class="row-actions">
        ${row.pending > 0 ? `<button class="mini-button" data-pay-member-costs="${row.memberId}" type="button"><i data-lucide="check"></i><span>Mark all paid</span></button>` : ""}
      </td>
    </tr>
  `).join("") : emptyRow("No member transaction costs to summarize", 6);
}

function renderMerry() {
  const filterMonth = qs("#merryFilterMonth")?.value || "";
  const search = (qs("#merrySearch")?.value || "").trim().toLowerCase();
  const contributions = state.merryContributions.filter((entry) => !filterMonth || entry.month === filterMonth).map((entry) => ({
    id: entry.id,
    month: entry.month,
    memberId: entry.memberId,
    record: "Contribution",
    amount: entry.amount,
    status: entry.required ? "Required" : "Voluntary",
    source: "contribution"
  }));
  const payouts = state.merryPayouts.filter((entry) => !filterMonth || entry.month === filterMonth).map((entry) => ({
    id: entry.id,
    month: entry.month,
    memberId: entry.memberId,
    record: `Payout${entry.order ? ` #${entry.order}` : ""}${entry.reference ? ` - ${entry.reference}` : ""}`,
    amount: entry.amount,
    status: "Received",
    source: "payout"
  }));
  const rows = [...contributions, ...payouts]
    .filter((entry) => [entry.month, memberName(entry.memberId), entry.record, entry.amount, entry.status].join(" ").toLowerCase().includes(search))
    .sort((a, b) => b.month.localeCompare(a.month));
  qs("#merryTable").innerHTML = rows.length ? rows.map((entry) => `
    <tr>
      <td>${entry.month}</td>
      <td>${escapeHtml(memberName(entry.memberId))}</td>
      <td>${entry.record}</td>
      <td class="num">${money(entry.amount)}</td>
      <td>${entry.status === "Received" ? pill(entry.status, "info") : pill(entry.status)}</td>
      <td class="row-actions">
        <button class="mini-button" data-edit-merry-${entry.source}="${entry.id}" type="button"><i data-lucide="pencil"></i><span>Edit</span></button>
        <button class="mini-button danger-button" data-delete-merry-${entry.source}="${entry.id}" type="button"><i data-lucide="trash-2"></i><span>Delete</span></button>
      </td>
    </tr>
    `).join("") : emptyRow(filterMonth ? `No merry-go records for ${monthName(filterMonth)}` : "No merry-go records yet", 6);
  renderMerryPayoutTools();
}

function renderDashboard(month) {
  const welfare = welfareReport(month);
  const merry = merryReport(month);
  const reserve = reserveStatus();
  const value = welfareValueSummary(month);
  renderFinancialKpis(month);
  renderFinancialAlerts(month);
  qs("#dashboardMetrics").innerHTML = [
    metric("Kit cash", value.ledger.closing.kitCash, "Money physically in the kit"),
    metric("Principal out", value.ledger.closing.pendingPrincipal, "Loan principal still with members"),
    metric("Interest expected", value.ledger.closing.pendingInterest, "Expected, not cash yet"),
    metric("Estimated position", value.closingTotal, `${monthName(month)} cash + outstanding`),
    metric("Merry-go collected", merry.contributions, `${merry.pendingCount} pending contributors`),
    metric(reserve.below ? "Kit reserve alert" : "Kit balance", reserve.balance, `${reserve.percent}% reserve: ${money(reserve.required)}`, reserve.below ? "danger" : "")
  ].join("");
  qs("#welfareMonthLabel").textContent = monthName(month);
  qs("#merryMonthLabel").textContent = monthName(month);
  qs("#welfareSummaryRows").innerHTML = summaryRows([
    ["Opening estimated position", value.ledger.opening.estimatedPosition],
    ["This month contributions", value.contributions],
    ["Estimated position before new interest", value.subtotalBeforeInterest],
    ["Interest on this month loans", value.newLoanInterest],
    ["Exit settlements reducing welfare position", value.exitSettlementReduction],
    ["Closing estimated position", value.closingTotal],
    ["Kit cash", value.ledger.closing.kitCash],
    ["Money out principal", value.ledger.closing.pendingPrincipal],
    ["Money out interest", value.ledger.closing.pendingInterest],
    ["Cash received this month", value.cashIn],
    ["Loans given this month", value.cashOut],
    ["All active pending principal", welfare.allPendingPrincipal],
    ["All active pending interest", welfare.allPendingInterest],
    ["Exit debt set-offs this month", welfare.exitLoanSetoff],
    ["Exit loan write-offs this month", welfare.exitWriteOff],
    ["Exit cash payments this month", welfare.exitCashPayout],
    ["Pending approved exit cash payments", welfare.pendingExitCashPayout],
    ["Defaulted loans", welfare.defaulted],
    ["Late payments", welfare.late]
  ]);
  qs("#merrySummaryRows").innerHTML = summaryRows([
    ["Contributions collected", merry.contributions],
    ["Payouts given", merry.payouts],
    ["Required contributors", merry.requiredCount],
    ["Paid minimum", merry.paidCount],
    ["Pending minimum amount", merry.pendingAmount]
  ]);
  renderMonthlyChart(welfare, merry);
}

function comparisonText(compare) {
  if (!compare || compare.value === null) return "No previous-month data";
  return `${compare.value >= 0 ? "Up" : "Down"} ${Math.abs(compare.value).toFixed(1)}% from previous month`;
}

function kpiMetric(label, amount, detail, tone = "") {
  return `<div class="metric ${tone}"><span>${label}</span><strong>${typeof amount === "number" ? money(amount) : amount}</strong><small>${detail}</small></div>`;
}

function renderFinancialKpis(month) {
  const kpis = financialKpis(selectedKpiPeriod, month);
  qsa("#kpiPeriodControls button").forEach((button) => button.classList.toggle("active", button.dataset.kpiPeriod === selectedKpiPeriod));
  qs("#kpiPeriodLabel").textContent = selectedKpiPeriod === "all" ? `All time through ${monthName(month)}` : `${selectedKpiPeriod} months through ${monthName(month)}`;
  qs("#financialKpiMetrics").innerHTML = [
    kpiMetric("Total welfare funds", kpis.cards.totalWelfareFunds, "Cash plus receivables"),
    kpiMetric("Available cash/funds", kpis.cards.availableCash, "Money currently available"),
    kpiMetric("Outstanding loans", kpis.cards.outstandingLoans, "Owed back by members"),
    kpiMetric("Total contributions", kpis.cards.totalContributions, comparisonText(kpis.comparisons.contributions)),
    kpiMetric("Interest earned", kpis.cards.interestEarned, "Interest received in period"),
    kpiMetric("Loan repayments", kpis.cards.loanRepayments, "Principal plus interest repaid"),
    kpiMetric("Transaction costs tracked", kpis.cards.transactionCosts, "Administrative; excluded from welfare funds"),
    kpiMetric("Active members", kpis.cards.activeMembers.toLocaleString("en-KE"), "Current active member count"),
    kpiMetric("Overdue loans", kpis.cards.overdueLoans.toLocaleString("en-KE"), "As of report month", kpis.cards.overdueLoans ? "danger" : ""),
    kpiMetric("Group loan exposure", `${kpis.cards.groupLoanExposurePercent}%`, "Outstanding vs permitted lending")
  ].join("");
  renderCashPosition(kpis.cashPosition);
  renderTrendChart("#moneyInOutChart", kpis.rows, [
    ["Money in", "moneyIn", "teal"],
    ["Money out", "moneyOut", "rose"]
  ]);
  renderTrendChart("#monthlyContributionsChart", kpis.rows, [["Contributions", "contributions", "green"]]);
  renderTrendChart("#loanFlowChart", kpis.rows, [
    ["Loans issued", "loansIssued", "blue"],
    ["Repaid", "loanRepayments", "gold"]
  ]);
  renderTrendChart("#outstandingLoanChart", kpis.rows, [["Outstanding", "outstandingLoans", "rose"]]);
  renderTrendChart("#welfareFundTrendChart", kpis.rows, [["Welfare funds", "welfareFund", "teal"]]);
}

function renderCashPosition(position) {
  const total = Math.max(1, Math.abs(position.availableCash) + position.outstandingLoans + position.receivables);
  qs("#cashPositionVisual").innerHTML = `
    <div>
      <span>Money currently available</span>
      <strong>${money(position.availableCash)}</strong>
      <em style="width:${Math.max(4, (Math.max(0, position.availableCash) / total) * 100)}%"></em>
    </div>
    <div>
      <span>Money currently owed back by members</span>
      <strong>${money(position.outstandingLoans)}</strong>
      <em class="loaned" style="width:${Math.max(4, (position.outstandingLoans / total) * 100)}%"></em>
    </div>
    <div>
      <span>Other receivables/assets</span>
      <strong>${money(position.receivables)}</strong>
      <em class="receivable" style="width:${Math.max(4, (position.receivables / total) * 100)}%"></em>
    </div>
  `;
}

function renderTrendChart(selector, rows, series) {
  const max = Math.max(...rows.flatMap((row) => series.map(([, key]) => Math.abs(Number(row[key] || 0)))), 1);
  qs(selector).innerHTML = rows.length ? rows.map((row) => `
    <div class="mini-trend-row">
      <span>${monthName(row.month).split(" ")[0]} ${row.month.slice(2, 4)}</span>
      <div>${series.map(([label, key, tone]) => `
        <label title="${label}: ${money(row[key])}">
          <i class="${tone}" style="width:${Math.max(3, (Math.abs(Number(row[key] || 0)) / max) * 100)}%"></i>
          <small>${escapeHtml(label)} ${money(row[key])}</small>
        </label>
      `).join("")}</div>
    </div>
  `).join("") : `<p class="action-note">No historical activity in this period.</p>`;
}

function renderFinancialAlerts(month) {
  const alerts = financialAlerts(month);
  qs("#financialAlertCount").textContent = `${alerts.length} item${alerts.length === 1 ? "" : "s"}`;
  qs("#financialAlerts").innerHTML = alerts.map((alert) => `
    <button class="alert-item ${alert.severity.toLowerCase()}" type="button" data-alert-target="${alert.target}">
      <strong>${alert.severity}</strong>
      <span>${escapeHtml(alert.message)}</span>
    </button>
  `).join("");
}

function renderMonthChecklist(month) {
  const checklist = checklistItems(month);
  const completed = checklist.filter((item) => item.done).length;
  qs("#checklistProgress").textContent = `${completed}/${checklist.length} complete`;
  qs("#monthChecklist").innerHTML = checklist.map((item) => `
    <label class="check-card ${item.done ? "done" : ""}">
      <input type="checkbox" data-checklist="${item.key}" ${item.done ? "checked" : ""} />
      <span><strong>${item.label}</strong><small>${item.detail}</small></span>
    </label>
  `).join("");
  const lastBackup = state.settings?.lastBackupAt || state.settings?.lastAutoBackupAt || "";
  qs("#backupReminderText").textContent = lastBackup ? `Last backup ${shortDateTime(lastBackup)}` : "No backup yet";
}

function checklistItems(month) {
  const manual = state.settings.monthChecklist?.[month] || {};
  const welfareMembers = membersFor("welfare");
  const welfareRows = welfareMemberDeficitRows(month);
  const welfareComplete = welfareMembers.length > 0 && welfareRows.every((row) => row.deficit <= 0);
  const merry = merryReport(month);
  const loansChecked = state.loans.every((loan) => loanComputed(loan).status !== "Overdue" && loanComputed(loan).status !== "New loan/double interest");
  return [
    { key: "welfare", label: "Welfare contributions checked", detail: welfareComplete ? "All welfare members look complete" : "Review pending welfare deficits", done: manual.welfare ?? welfareComplete },
    { key: "loans", label: "Loan status reviewed", detail: loansChecked ? "No overdue loan alert" : "Some loans need attention", done: manual.loans ?? loansChecked },
    { key: "merry", label: "Merry-go payout recorded", detail: merry.payouts > 0 ? `${money(merry.payouts)} paid this month` : "No payout recorded this month", done: manual.merry ?? merry.payouts > 0 },
    { key: "backup", label: "JSON backup exported", detail: state.settings.lastBackupAt ? `Last export ${shortDateTime(state.settings.lastBackupAt)}` : "Export a backup outside the app", done: manual.backup ?? inMonth(state.settings.lastBackupAt, month) }
  ];
}

function renderBackup() {
  if (!qs("#backupSummary")) return;
  const counts = backupCounts();
  const lastExport = state.settings?.lastBackupAt;
  const lastAuto = state.settings?.lastAutoBackupAt;
  qs("#backupStatusText").textContent = lastExport ? `Last exported ${shortDateTime(lastExport)}` : "No exported backup yet";
  qs("#backupSummary").innerHTML = `
    <div>${pill("Records")} ${counts.members} members, ${counts.welfare} welfare rows, ${counts.loans} loans, ${counts.costs} costs, ${counts.merry} merry-go rows</div>
    <div>${pill("Auto backup", "info")} ${lastAuto ? shortDateTime(lastAuto) : "Waiting for first save"}</div>
    <div>${pill("Manual export", lastExport ? "" : "warn")} ${lastExport ? shortDateTime(lastExport) : "Recommended before updates"}</div>
    <div>${pill("Snapshots")} ${(state.settings?.autoBackups || []).length} automatic copies kept inside the app</div>
  `;
}

function renderConstitution() {
  const form = qs("#constitutionForm");
  if (!form) return;
  const text = state.settings?.constitutionText || constitutionTemplateText || "";
  const field = form.elements.constitutionText;
  if (document.activeElement !== field) field.value = text;
  field.readOnly = !constitutionEditing;
  qs("#saveConstitution").hidden = !constitutionEditing;
  const status = qs("#constitutionStatus");
  if (status) status.textContent = state.settings?.constitutionUpdatedAt
    ? `Last edited ${shortDateTime(state.settings.constitutionUpdatedAt)}`
    : "Built-in constitution";
  const editButton = qs("#editConstitution");
  if (editButton) editButton.title = constitutionEditing ? "Stop editing" : "Edit constitution";
}

async function loadBuiltInConstitution() {
  if (constitutionTemplateText) return constitutionTemplateText;
  const response = await fetch("constitution-template.txt", { cache: "no-store" });
  if (!response.ok) throw new Error("The built-in constitution could not be loaded");
  constitutionTemplateText = await response.text();
  return constitutionTemplateText;
}

async function ensureConstitutionText() {
  if (state.settings?.constitutionText?.trim()) return false;
  state.settings.constitutionText = await loadBuiltInConstitution();
  state.settings.constitutionUpdatedAt ||= "";
  stateNeedsMigrationSave = true;
  return true;
}

async function saveConstitution(form) {
  const text = String(form.elements.constitutionText.value || "").trim();
  if (!text) {
    toast("The constitution cannot be empty");
    return;
  }
  state.settings.constitutionText = text;
  state.settings.constitutionUpdatedAt = new Date().toISOString();
  constitutionEditing = false;
  await saveState();
  renderConstitution();
  if (window.lucide) lucide.createIcons();
  toast("Constitution saved");
}

async function restoreBuiltInConstitution() {
  if (!window.confirm("Replace the current constitution text with the built-in version?")) return;
  state.settings.constitutionText = await loadBuiltInConstitution();
  state.settings.constitutionUpdatedAt = "";
  constitutionEditing = false;
  await saveState();
  renderConstitution();
  if (window.lucide) lucide.createIcons();
  toast("Built-in constitution restored");
}

function backupCounts() {
  return {
    members: state.members.length,
    welfare: state.welfare.length,
    loans: state.loans.length + state.loanPayments.length,
    costs: (state.transactionCosts || []).length,
    merry: state.merryContributions.length + state.merryPayouts.length
  };
}

function shortDateTime(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });
}

function renderMonthlyChart(welfare, merry) {
  const items = [
    ["Welfare cash in", welfare.registration + welfare.monthly + welfare.other + welfare.principalPaid + welfare.interestEarned, "teal"],
    ["Loans issued", welfare.loansGiven, "blue"],
    ["Interest paid", welfare.interestEarned, "gold"],
    ["Merry-go collected", merry.contributions, "green"],
    ["Merry-go payouts", merry.payouts, "rose"]
  ];
  const max = Math.max(...items.map(([, value]) => value), 1);
  qs("#monthlyChart").innerHTML = items.map(([label, value, tone]) => `
    <div class="chart-row">
      <div class="chart-label"><span>${label}</span><strong>${money(value)}</strong></div>
      <div class="chart-track"><span class="chart-bar ${tone}" style="width:${Math.max(4, (value / max) * 100)}%"></span></div>
    </div>
  `).join("");
}

function renderReports(month) {
  const welfare = welfareReport(month);
  const merry = merryReport(month);
  const value = welfareValueSummary(month);
  const costs = transactionCostSummary(monthEnd(month));
  qs("#simpleReportLabel").textContent = monthName(month);
  qs("#simpleReportMetrics").innerHTML = [
    metric("Cash collected", value.cashIn, "Welfare cash received"),
    metric("Loans given", value.cashOut, "Principal issued"),
    metric("Kit cash", value.ledger.closing.kitCash, "Money physically in the kit"),
    metric("Money out", value.ledger.closing.pendingPrincipal, "Principal still with members"),
    metric("Pending costs", costs.pending, "Transaction costs members owe"),
    metricText("Merry-go in/out", `${money(merry.contributions)} / ${money(merry.payouts)}`, "Collected / paid out")
  ].join("");
  renderFinancialReconciliation(month);
  qs("#reportWelfareRows").innerHTML = summaryRows([
    ["Opening estimated position", value.ledger.opening.estimatedPosition],
    ["This month contributions", value.contributions],
    ["Estimated position before new interest", value.subtotalBeforeInterest],
    ["Interest on this month loans", value.newLoanInterest],
    ["Closing estimated position", value.closingTotal],
    ["Kit cash", value.ledger.closing.kitCash],
    ["Money out principal", value.ledger.closing.pendingPrincipal],
    ["Money out interest", value.ledger.closing.pendingInterest],
    ["Cash received this month", value.cashIn],
    ["Loan principal issued this month", value.cashOut],
    ["Registration fees collected", welfare.registration],
    ["Monthly welfare contributions", welfare.monthly],
    ["Other welfare income", welfare.other],
    ["Loans issued in report month", welfare.loansGiven],
    ["Normal 20% interest on report-month loans", welfare.interestExpected],
    ["Principal paid during report month", welfare.principalPaid],
    ["Interest paid during report month", welfare.interestEarned],
    ["Pending principal on report-month loans", welfare.pendingPrincipal],
    ["Pending interest on report-month loans", welfare.pendingInterest],
    ["All active pending principal", welfare.allPendingPrincipal],
    ["All active pending interest", welfare.allPendingInterest],
    ["Pending transaction costs", costs.pending],
    ["Defaulted loans", welfare.defaulted],
    ["Late-paid report-month loans", welfare.late],
    ["All overdue loans", welfare.overdue]
  ]);
  qs("#reportMerryRows").innerHTML = summaryRows([
    ["Merry-go contributions", merry.contributions],
    ["Merry-go payouts", merry.payouts],
    ["Members required to pay", merry.requiredCount],
    ["Members who paid minimum", merry.paidCount],
    ["Pending contributors", merry.pendingCount],
    ["Pending amount", merry.pendingAmount]
  ]);
  const pendingLoans = state.loans
    .filter((loan) => loan.issued <= monthEnd(month))
    .map((loan) => ({ loan, recovery: loanRecoveryStatus(loan, monthEnd(month)) }))
    .filter(({ recovery }) => recovery.balance.totalPending > 0)
    .map(({ loan, recovery }) => `
      <tr><td>${escapeHtml(memberName(loan.memberId))}</td><td>Welfare loan</td><td>${recoveryStatusPill(recovery)}</td><td class="num">${money(recovery.balance.totalPending)}</td></tr>
    `);
  const merryPending = merry.pendingMembers.map((memberId) => `
    <tr><td>${escapeHtml(memberName(memberId))}</td><td>Merry-go</td><td>${monthName(month)} required payout contribution</td><td class="num">${money(merry.pendingRows.find((row) => row.memberId === memberId)?.pending || MERRY_MINIMUM)}</td></tr>
  `);
  const costPending = costs.rows
    .filter(({ computed }) => computed.pending > 0)
    .map(({ cost, computed }) => `
      <tr><td>${escapeHtml(memberName(cost.memberId))}</td><td>Transaction cost</td><td>${escapeHtml(cost.note || cost.category || "Cost pending")}</td><td class="num">${money(computed.pending)}</td></tr>
    `);
  qs("#pendingTable").innerHTML = [...pendingLoans, ...merryPending, ...costPending].join("") || emptyRow("No pending balances for this report month", 4);
}

function renderFinancialReconciliation(month) {
  const reconciliation = financialReconciliation(month);
  const table = qs("#financialReconciliationRows");
  const warnings = qs("#financialReconciliationWarnings");
  if (!table || !warnings) return;
  table.innerHTML = summaryRows([
    ["Opening estimated position", reconciliation.openingPosition],
    ["Contributions received", reconciliation.contributions],
    ["Interest charged on new loans", reconciliation.interestCharged],
    ["Exit settlements reducing welfare position", reconciliation.exitSettlementReduction],
    ["Expected closing estimated position", reconciliation.expectedClosing],
    ["Actual closing estimated position", reconciliation.actualClosing],
    ["Difference", reconciliation.difference]
  ]);
  const balanced = Math.abs(reconciliation.difference) < 0.01;
  warnings.innerHTML = reconciliation.warnings.length
    ? reconciliation.warnings.map((warning) => `<p>${pill("Review", "warn")} ${escapeHtml(warning)}</p>`).join("")
    : `${balanced ? pill("Balanced") : pill("Review", "warn")} ${balanced ? "Recorded payments agree with this month’s closing estimated position." : "The recorded closing position needs review."}`;
}

function renderRangeReport() {
  const start = qs("#rangeStartMonth")?.value || qs("#reportMonth").value || currentMonth();
  const end = qs("#rangeEndMonth")?.value || qs("#reportMonth").value || currentMonth();
  if (!qs("#rangeReportRows")) return;
  if (start > end) {
    qs("#rangeReportRows").innerHTML = emptyRow("Start month must be before end month", 2);
    return;
  }
  const report = rangeReport(start, end);
  const openingValue = report.openingWelfare.totalValue;
  const contributions = report.welfare.registration + report.welfare.monthly + report.welfare.other;
  const interestOnLoans = report.months.reduce((total, month) => total + welfareValueSummary(month).newLoanInterest, 0);
  const subtotalBeforeInterest = openingValue + contributions;
  const costs = transactionCostSummary(monthEnd(end));
  qs("#rangeReportRows").innerHTML = summaryRows([
    ["Selected months", report.months.length],
    ["Opening estimated position", openingValue],
    ["Range contributions", contributions],
    ["Estimated position before new interest", subtotalBeforeInterest],
    ["Interest on range loans", interestOnLoans],
    ["Closing estimated position", report.closingWelfare.estimatedPosition],
    ["Closing kit cash", report.closingWelfare.kitCash],
    ["Money out principal", report.closingWelfare.pendingPrincipal],
    ["Money out interest", report.closingWelfare.pendingInterest],
    ["Cash received in range", report.welfare.totalWelfareIn],
    ["Loans given in range", report.welfare.principalOut],
    ["Exit settlements reducing welfare position", report.welfare.exitSettlementReduction],
    ["Total principal in", report.welfare.principalIn],
    ["Total interest in", report.welfare.interestIn],
    ["Total principal out", report.welfare.principalOut],
    ["Merry-go total in", report.totalMerryIn],
    ["Merry-go total out", report.totalMerryOut],
    ["Pending transaction costs", costs.pending],
    ["Combined total in", report.totalIn],
    ["Combined total out", report.totalOut],
    ["Combined net", report.net]
  ]);
}

function renderWelfareDetail(month) {
  const rows = welfareMemberDeficitRows(month).map(({ member, expected, paid, deficit }) => `
      <tr>
        <td>${escapeHtml(member.name)}</td>
        <td class="num">${money(expected)}</td>
        <td class="num">${money(paid)}</td>
        <td class="num">${money(deficit)}</td>
        <td>${deficit > 0 ? pill("Pending", "warn") : pill("Complete")}</td>
      </tr>
    `);
  qs("#welfareDeficitTable").innerHTML = rows.join("") || emptyRow("No welfare members yet", 5);

  const loanRows = state.loans
    .map((loan) => ({ loan, computed: loanComputed(loan, monthEnd(month)), recovery: loanRecoveryStatus(loan, monthEnd(month)) }))
    .filter(({ recovery }) => recovery.balance.totalPending > 0)
    .sort((a, b) => a.loan.due.localeCompare(b.loan.due))
    .map(({ loan, computed, recovery }) => `
      <tr>
        <td>${escapeHtml(memberName(loan.memberId))}</td>
        <td>${loan.due}${computed.graceUntil ? `<br><small>Grace to ${computed.graceUntil}</small>` : ""}</td>
        <td class="num">${money(recovery.balance.principal)}</td>
        <td class="num">${money(recovery.balance.interest)}</td>
        <td class="num">${money(recovery.balance.totalPending)}</td>
        <td>${recoveryStatusPill(recovery)}</td>
      </tr>
    `);
  qs("#loanWatchTable").innerHTML = loanRows.join("") || emptyRow("No open welfare loans", 6);
}

function welfareMemberDeficitRows(month) {
  return membersFor("welfare").map((member) => {
    normalizeMember(member);
    const expectedMonthly = member.contributionStartMonth && member.contributionStartMonth <= month ? WELFARE_MONTHLY : 0;
    const expectedRegistration = member.registered ? WELFARE_REGISTRATION : 0;
    const expected = expectedRegistration + expectedMonthly;
    const paid = state.welfare
      .filter((entry) => entry.memberId === member.id && (entry.type === "registration" || (entry.type === "monthly" && inMonth(entry.date, month))))
      .reduce((total, entry) => total + Number(entry.amount || 0), 0);
    return { member, expected, paid, deficit: Math.max(0, expected - paid) };
  });
}

function renderMerryOrder(month) {
  hydrateMerryOrderControls();
  const slots = merryPayoutSlots();
  const cycleStart = state.settings?.merryCycleStartMonth || "";
  qs("#merryCycleLabel").textContent = cycleStart ? `Current cycle from ${monthName(cycleStart)}` : "Who has received and who is next";
  const rows = slots.map((slot) => {
    const { member, payout } = slot;
    return `
    <tr>
       <td>${slot.order}</td>
       <td>${escapeHtml(member?.name || titleCase(slot.name))}</td>
       <td>${payout?.month || "-"}</td>
       <td class="num">${payout ? money(payout.amount) : money(0)}</td>
       <td>${payout ? pill("Received", "info") : pill(member ? "Pending turn" : "Member missing", "warn")}</td>
     </tr>
   `;
  });
  qs("#payoutOrderTable").innerHTML = rows.join("");

  const required = merryRequiredRows(month);
  qs("#merryRequiredPendingTable").innerHTML = required.length ? required.map((row) => `
    <tr>
      <td>${escapeHtml(memberName(row.memberId))}</td>
      <td>${escapeHtml([...new Set(row.basis)].join(", "))}</td>
      <td class="num">${money(row.expected)}</td>
      <td class="num">${money(row.paid)}</td>
      <td class="num">${money(row.pending)}</td>
    </tr>
  `).join("") : emptyRow("No required merry-go obligations for this month", 5);
}

function hydrateMerryOrderControls() {
  const form = qs("#merryOrderForm");
  if (!form) return;
  if (document.activeElement === form.elements.order || document.activeElement === form.elements.cycleStartMonth) return;
  form.elements.order.value = currentMerryOrder().join("\n");
  form.elements.cycleStartMonth.value = state.settings?.merryCycleStartMonth || "";
}

async function saveMerryOrder(form) {
  const order = form.elements.order.value
    .split(/\r?\n|,/)
    .map((name) => name.trim())
    .filter(Boolean);
  if (!order.length) {
    toast("Add at least one member to the payout order");
    return;
  }
  state.settings.merryOrder = order;
  state.settings.merryCycleStartMonth = form.elements.cycleStartMonth.value || "";
  await saveState();
  render();
  toast("Payout order saved");
}

async function startNewMerryCycle() {
  const month = qs("#reportMonth").value || currentMonth();
  if (!confirm(`Start a new merry-go cycle from ${monthName(month)}? Existing records stay saved, but older payouts will not count as received in the order table.`)) return;
  state.settings.merryCycleStartMonth = month;
  await saveState();
  render();
  toast("New payout cycle started");
}

function currentMerryOrder() {
  return state.settings?.merryOrder?.length ? state.settings.merryOrder : MERRY_ORDER;
}

function findMerryOrderMember(name) {
  const target = name.toLowerCase();
  return membersFor("merry").find((member) => member.name.toLowerCase().includes(target));
}

function merryPayoutSlots() {
  const cycleStart = state.settings?.merryCycleStartMonth || "";
  return currentMerryOrder().map((name, index) => {
    const member = findMerryOrderMember(name);
    const payouts = member
      ? state.merryPayouts
        .filter((payout) => payout.memberId === member.id && (!cycleStart || payout.month >= cycleStart))
        .filter((payout) => !Number(payout.order) || Number(payout.order) === index + 1)
        .sort((a, b) => b.month.localeCompare(a.month))
      : [];
    return { order: index + 1, name, member, payout: payouts[0] || null, received: Boolean(payouts[0]) };
  });
}

function nextMerryPayoutSlot() {
  return merryPayoutSlots().find((slot) => slot.member && !slot.received) || null;
}

function merryPayoutBatchPlan(orders = []) {
  const selected = new Set(orders.map(Number));
  return merryPayoutSlots().filter((slot) => selected.has(slot.order) && slot.member && !slot.received);
}

function renderMerryPayoutTools() {
  const nextLabel = qs("#merryNextPayout");
  const slotsContainer = qs("#merryBatchSlots");
  if (!nextLabel || !slotsContainer) return;
  const next = nextMerryPayoutSlot();
  nextLabel.innerHTML = next
    ? `${pill("Next", "info")} #${next.order} ${escapeHtml(next.member.name)}`
    : `${pill("Cycle complete")} Start a new cycle to begin again.`;
  const slots = merryPayoutSlots().filter((slot) => slot.member && !slot.received);
  slotsContainer.innerHTML = slots.length ? slots.map((slot) => `
    <div class="merry-batch-slot">
      <label class="check-row"><input type="checkbox" data-merry-batch-slot="${slot.order}" /><span>#${slot.order} ${escapeHtml(slot.member.name)}</span></label>
      <label>Amount<input type="number" min="1" step="1" data-merry-batch-amount="${slot.order}" placeholder="0" /></label>
    </div>
  `).join("") : `<span class="muted">No unpaid payout positions in this cycle.</span>`;
}

function titleCase(value) {
  return String(value).replace(/\b\w/g, (char) => char.toUpperCase());
}

function syncLoanTypeRate() {
  const form = qs("#loanForm");
  if (!form) return;
  const type = form.elements.type.value || "standard";
  const rateInput = form.elements.interestRatePercent;
  if (type === "interestFree") {
    rateInput.value = 0;
    rateInput.readOnly = true;
  } else if (type === "standard") {
    rateInput.value = Math.round(LOAN_INTEREST_RATE * 1000) / 10;
    rateInput.readOnly = true;
  } else if (type === "emergency") {
    rateInput.value = Math.round(LOAN_TYPES.emergency.rate * 1000) / 10;
    rateInput.readOnly = true;
  } else {
    rateInput.readOnly = false;
    if (!rateInput.value) rateInput.value = Math.round(LOAN_INTEREST_RATE * 1000) / 10;
  }
}

function renderLoanReserve() {
  const form = qs("#loanForm");
  if (!form) return;
  form.elements.reservePercent.value = Number(state.settings?.reservePercent ?? DEFAULT_RESERVE_PERCENT);
  form.elements.maxLendingPercent.value = Number(state.settings?.maxLendingPercent ?? DEFAULT_MAX_LENDING_PERCENT);
  form.elements.maxMemberExposurePercent.value = Number(state.settings?.maxMemberExposurePercent ?? DEFAULT_MAX_MEMBER_EXPOSURE_PERCENT);
  form.elements.maxIndividualLoanAmount.value = Number(state.settings?.maxIndividualLoanAmount ?? DEFAULT_MAX_INDIVIDUAL_LOAN);
  syncLoanTypeRate();
  const principal = Number(form.elements.principal.value || 0);
  if (!form.elements.loanId.value && !form.elements.transactionCost.value) form.elements.transactionCost.value = mpesaSendCost(principal);
  const transactionCost = Number(form.elements.transactionCost.value || 0);
  const editingLoanId = form.elements.loanId.value;
  const existingLoan = state.loans.find((loan) => loan.id === editingLoanId);
  const extraLoan = Math.max(0, principal - Number(existingLoan?.principal || 0));
  const reserve = reserveStatus(extraLoan);
  qs("#loanReserveStatus").innerHTML = `${reserve.below ? pill("Below reserve", "danger") : pill("Reserve ok")} Treasurer fee: <strong>${money(transactionCost)}</strong>. Kit balance after principal: <strong>${money(reserve.balance)}</strong> / reserve ${money(reserve.required)}`;
  const memberId = form.elements.memberId.value;
  if (!memberId) {
    qs("#loanDecisionSupport").innerHTML = `<div>${pill("Choose member", "info")} Select a member to see credit score and safe borrowing limits.</div>`;
    return;
  }
  const decision = recommendedBorrowing(memberId, principal, editingLoanId);
  const defaultAdjustment = decision.defaultReduction.reductionApplies
    ? "50% next-loan ceiling"
    : "No default reduction";
  qs("#loanDecisionSupport").innerHTML = `
    <div class="decision-grid">
      <div><span>Requested amount</span><strong>${money(decision.requestedAmount)}</strong></div>
      <div><span>Current outstanding</span><strong>${money(decision.currentOutstanding)}</strong></div>
      <div><span>Credit score</span><strong>${decision.credit.score} - ${decision.credit.classification}</strong></div>
      <div><span>Recorded monthly contributions</span><strong>${money(decision.recordedContributions)}</strong></div>
      <div><span>Normal personal ceiling</span><strong>${money(decision.normalPersonalCeiling)}</strong></div>
      <div><span>${escapeHtml(defaultAdjustment)}</span><strong>${money(decision.defaultAdjustedCeiling)}</strong></div>
      <div><span>Score-band ceiling</span><strong>${money(decision.scoreBasedCeiling)}</strong></div>
      <div><span>Recommended maximum</span><strong>${money(decision.recommendedMaximum)}</strong></div>
      <div><span>Available borrowing capacity</span><strong>${money(decision.availableBorrowingCapacity)}</strong></div>
      <div><span>After this request</span><strong>${money(decision.remainingAfterRequest)} remaining</strong></div>
      <div><span>Group status</span><strong>${decision.group.status}</strong></div>
    </div>
    <div class="credit-breakdown">
      <span>${escapeHtml(decision.scoreBand.label)}</span>
      <span>Registration: <strong>${decision.eligibility.registrationComplete ? "complete" : `${money(decision.eligibility.registrationPaid)} recorded`}</strong></span>
      <span>Consecutive paid months: <strong>${decision.eligibility.longestConsecutiveMonthlyContributions}/3</strong></span>
      ${decision.credit.breakdown.map((item) => `<span>${escapeHtml(item.label)}: <strong>${item.score}/${item.max}</strong></span>`).join("")}
    </div>
    <div class="decision-grid">
      <div><span>Total welfare funds</span><strong>${money(decision.group.totalWelfareFunds)}</strong></div>
      <div><span>Outstanding loans</span><strong>${money(decision.group.outstandingLoans)}</strong></div>
      <div><span>Maximum permitted lending</span><strong>${money(decision.group.maxPermittedLending)}</strong></div>
      <div><span>Available lending capacity</span><strong>${money(decision.group.availableLendingCapacity)}</strong></div>
      <div><span>Reserve amount</span><strong>${money(decision.group.reserveAmount)}</strong></div>
      <div><span>Current exposure</span><strong>${decision.group.currentExposurePercent}%</strong></div>
    </div>
    ${decision.warnings.length ? `<div class="decision-warnings">${decision.warnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join("")}</div>` : `<div>${pill("Healthy")} Request is inside the current recommended limits.</div>`}
  `;
}

function metric(label, amount, detail, tone = "") {
  return `<div class="metric ${tone}"><span>${label}</span><strong>${money(amount)}</strong><small>${detail}</small></div>`;
}

function metricText(label, value, detail, tone = "") {
  return `<div class="metric ${tone}"><span>${label}</span><strong>${escapeHtml(value)}</strong><small>${detail}</small></div>`;
}

function summaryRows(rows) {
  return rows.map(([label, value]) => `
    <tr><td>${label}</td><td class="num">${formatSummaryValue(label, value)}</td></tr>
  `).join("");
}

function formatSummaryValue(label, value) {
  if (typeof value !== "number") return value;
  const lower = label.toLowerCase();
  if (lower === "selected months" || lower.includes("member") || lower.includes("contributors") || lower === "defaulted loans" || lower === "late payments" || lower === "late-paid report-month loans" || lower === "all overdue loans") {
    return value.toLocaleString("en-KE");
  }
  return money(value);
}

function emptyRow(message, columns) {
  return `<tr><td colspan="${columns}">${message}</td></tr>`;
}

function labelFor(type) {
  return ({
    monthly: "Monthly contribution",
    registration: "Registration fee",
    other: "Other welfare income"
  })[type] || type;
}

function pill(text, tone = "") {
  return `<span class="pill ${tone}">${text}</span>`;
}

function statusPill(status) {
  if (status === "Paid") return pill(status);
  if (status === "Grace period") return pill(status, "warn");
  if (status === "New loan/double interest" || status === "Overdue") return pill(status, "danger");
  return pill(status, "info");
}

function contributionStatusPill(status) {
  if (status === "Paid" || status === "Recorded") return pill(status);
  if (status === "Partial") return pill(status, "warn");
  if (status === "Missed") return pill(status, "danger");
  return pill(status, "info");
}

function compactContributionStatus(status) {
  const labels = {
    Paid: "✓ Paid",
    Partial: "~ Partial",
    Missed: "✕ Missed",
    "Not Applicable": "— Not Applicable",
    "No record": "— No record"
  };
  const tone = status === "Paid" ? "" : status === "Partial" ? "warn" : status === "Missed" ? "danger" : "info";
  return pill(labels[status] || status, tone);
}

function memberInitials(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : parts[0]?.slice(0, 2) || "?").toUpperCase();
}

function compactContributionMark(status) {
  const marks = {
    Paid: "✓",
    Partial: "~",
    Missed: "✕",
    "Not Applicable": "—",
    "No record": "—"
  };
  const tone = status === "Paid" ? "paid" : status === "Partial" ? "partial" : status === "Missed" ? "missed" : "na";
  return `<span class="status-mark ${tone}" title="${escapeHtml(status)}">${marks[status] || "—"}</span>`;
}

function openMemberStatement(memberId) {
  navigateTo("member-history");
  qs("#statementMemberSelect").value = memberId;
  state.settings.membersListCollapsed = true;
  renderMemberStatement();
  renderMembers();
  if (window.lucide) lucide.createIcons();
  saveState().catch((error) => toast(error.message));
  qs("#memberStatementPanel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function startExitRecovery(memberId) {
  const asOf = statementAsOf();
  const loan = state.loans
    .filter((item) => item.memberId === memberId)
    .sort((a, b) => a.issued.localeCompare(b.issued) || a.id.localeCompare(b.id))
    .find((item) => adjustedLoanBalance(item.id, asOf).totalPending > 0);
  if (!loan) {
    toast("This exited member has no recoverable loan balance");
    return;
  }
  navigateTo("loans");
  const form = qs("#loanPaymentForm");
  cancelLoanPaymentEdit();
  renderLoanPaymentOptions(loan.id);
  form.elements.loanId.value = loan.id;
  form.elements.date.value = today();
  renderLoanPaymentAssist();
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function updateStatementContributionStart(memberId) {
  const member = state.members.find((item) => item.id === memberId);
  const input = qs("#statementContributionStartMonth");
  if (!member || !input) return;
  const nextMonth = input.value;
  if (!nextMonth) {
    toast("Choose a contribution start month");
    return;
  }
  member.contributionStartMonth = nextMonth;
  normalizeMember(member);
  await saveState();
  render();
  qs("#statementMemberSelect").value = memberId;
  renderMemberStatement();
  toast("Contribution start month updated");
}

function renderMemberExitSettlement(settlement) {
  const container = qs("#memberExitSettlement");
  if (!container || !settlement) return;
  container.innerHTML = `
    <div><span>Final contribution month</span><strong>${settlement.finalContributionMonth ? escapeHtml(monthName(settlement.finalContributionMonth)) : "-"}</strong></div>
    <div><span>Recorded monthly contributions</span><strong>${money(settlement.monthlyContributions)}</strong></div>
    <div><span>Recorded registration payment</span><strong>${money(settlement.registrationPayment)}</strong></div>
    <div><span>Contribution return allowed</span><strong>${money(settlement.contributionReturnEligible)}</strong></div>
    <div><span>Registration return allowed</span><strong>${money(settlement.registrationReturnEligible)}</strong></div>
    <div><span>Member's interest paid to Group</span><strong>${money(settlement.individualInterestPaid)}</strong></div>
    <div><span>Interest counted through</span><strong>${escapeHtml(settlement.interestShareAsOf)}</strong></div>
    <div><span>Interest divisor</span><strong>${settlement.interestShareDivisor} welfare members</strong></div>
    <div><span>Interest benefit (${money(settlement.individualInterestPaid)} / ${settlement.interestShareDivisor})</span><strong>${moneyExact(settlement.interestReturnAmount)}</strong></div>
    <div><span>Total exit benefit</span><strong>${moneyExact(settlement.totalExitBenefit)}</strong></div>
    <div><span>Loan balance</span><strong>${money(settlement.loanBalance)}</strong></div>
    <div><span>Recovered by monthly-contribution set-off</span><strong>${money(settlement.monthlyContributionSetoff)}</strong></div>
    <div><span>Recovered by registration set-off</span><strong>${money(settlement.registrationSetoff)}</strong></div>
    <div><span>Recovered by interest-benefit set-off</span><strong>${money(settlement.interestSetoff)}</strong></div>
    <div><span>Total recovered by set-off</span><strong>${money(settlement.loanSetoff)}</strong></div>
    <div><span>Cash exit payment</span><strong>${moneyExact(settlement.cashPayout)}</strong></div>
    <div><span>Settlement date</span><strong>${settlement.settlementDate ? escapeHtml(settlement.settlementDate) : "Choose a date"}</strong></div>
    <div><span>Cash payment impact</span><strong>${settlement.cashPayoutStatus === "paid" ? `${moneyExact(settlement.cashPayout)} reduces kit cash` : "Not paid; kit cash unchanged"}</strong></div>
    <div><span>${settlement.groupDeclaredDefault ? "Group-declared default balance" : "Automatic default balance"}</span><strong>${money(settlement.defaultedLoanBalance)}</strong></div>
    <div><span>Pending recovery before write-off</span><strong>${money(settlement.pendingRecoveryBeforeWriteOff)}</strong></div>
    <div><span>Approved unrecoverable/write-off</span><strong>${money(settlement.writeOffAmount)}</strong></div>
    <div class="settlement-total"><span>Still pending recovery after exit decision</span><strong>${money(settlement.recoverableLoanBalance)}</strong></div>
    <p class="exit-settlement-note">${escapeHtml(settlement.refundPolicy.detail)} ${escapeHtml(settlement.excludedItems)}</p>
  `;
}

function renderMemberExitAudit(member) {
  const container = qs("#memberExitAuditTrail");
  if (!container) return;
  const history = [...(member?.exit?.history || [])].sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  container.innerHTML = history.length
    ? history.map((entry) => `<div><strong>${escapeHtml(entry.action || "Exit activity")}</strong><span>${escapeHtml(shortDateTime(entry.at))}${entry.approvedBy ? ` · ${escapeHtml(entry.approvedBy)}` : ""}</span><small>${escapeHtml(entry.details || "")}</small></div>`).join("")
    : `<p>No changes have been recorded yet. Saving this exit will start its history.</p>`;
}

function memberExitFormOptions(form) {
  return {
    finalContributionMonth: form.elements.finalContributionMonth.value,
    settlementDate: form.elements.settlementDate.value,
    policy: form.elements.exitPolicy.value,
    contributionReturnAmount: Number(form.elements.contributionReturnAmount.value || 0),
    interestSharePolicy: form.elements.interestSharePolicy.value,
    interestShareCutoff: form.elements.interestShareCutoff.value,
    interestShareDivisor: Number(form.elements.interestShareDivisor.value || 0),
    defaultDisposition: form.elements.defaultDisposition.value,
    writeOffAmount: Number(form.elements.writeOffAmount.value || 0),
    cashPayoutStatus: form.elements.cashPayoutStatus.value
  };
}

function syncMemberExitEffectiveMonth(form) {
  const finalMonth = form.elements.finalContributionMonth.value;
  const effectiveMonth = effectiveExitMonth(finalMonth);
  form.elements.effectiveMonth.value = effectiveMonth;
  const label = qs("#memberExitEffectiveMonth");
  if (label) label.textContent = effectiveMonth ? monthName(effectiveMonth) : "-";
  return effectiveMonth;
}

function applyMemberExitPolicy(form) {
  const memberId = form.elements.memberId.value;
  if (!memberId) return;
  const finalMonth = form.elements.finalContributionMonth.value;
  const policy = form.elements.exitPolicy.value;
  const allowed = exitPolicyReturnsMonthlyContributions(policy)
    ? refundableMonthlyContributions(memberId, finalMonth) + (exitPolicyReturnsRegistration(policy) ? recordedRegistrationPayment(memberId, finalMonth) : 0)
    : 0;
  form.elements.contributionReturnAmount.value = allowed;
  refreshMemberExitSettlement();
}

function applyMemberExitInterestPolicy(form) {
  const memberId = form.elements.memberId.value;
  if (!memberId) return;
  const finalMonth = form.elements.finalContributionMonth.value;
  const divisor = welfareMemberCountForExit(finalMonth);
  form.elements.interestShareDivisor.value = divisor || 1;
  refreshMemberExitSettlement();
}

function applyMemberExitDefaultDisposition(form) {
  const disposition = form.elements.defaultDisposition.value;
  if (!disposition.includes("write-off")) {
    form.elements.writeOffAmount.value = 0;
    refreshMemberExitSettlement();
    return;
  }
  const effectiveMonth = syncMemberExitEffectiveMonth(form);
  const preview = memberExitSettlement(form.elements.memberId.value, statementAsOf(), effectiveMonth, {
    ...memberExitFormOptions(form),
    writeOffAmount: 0
  });
  if (disposition === "Defaulted - full write-off") form.elements.writeOffAmount.value = preview.loanBalance - preview.loanSetoff;
  refreshMemberExitSettlement();
}

function refreshMemberExitSettlement() {
  const form = qs("#memberExitForm");
  if (!form?.elements.memberId.value) return;
  const effectiveMonth = syncMemberExitEffectiveMonth(form);
  renderMemberExitSettlement(memberExitSettlement(
    form.elements.memberId.value,
    statementAsOf(),
    effectiveMonth,
    memberExitFormOptions(form)
  ));
}

function openMemberExit(memberId) {
  const member = state.members.find((item) => item.id === memberId);
  const modal = qs("#memberExitModal");
  const form = qs("#memberExitForm");
  if (!member || !modal || !form) return;
  normalizeMember(member);
  const existing = memberExitRecord(member);
  form.reset();
  form.elements.memberId.value = member.id;
  form.elements.finalContributionMonth.value = existing?.finalContributionMonth
    || finalContributionMonth(member, existing?.effectiveMonth || "", statementAsOf());
  form.elements.reason.value = existing?.reason || "Voluntary exit";
  form.elements.settlementDate.value = existing?.settlementDate || today();
  form.elements.exitPolicy.value = existing?.policy || state.settings.memberExitRefundPolicy || "no-refund";
  form.elements.interestSharePolicy.value = existing?.interestSharePolicy || state.settings.memberExitInterestSharePolicy || "none";
  form.elements.interestShareCutoff.value = existing?.interestShareCutoff || state.settings.memberExitInterestShareCutoff || "final-contribution-month";
  form.elements.interestShareDivisor.value = Number(existing?.interestShareDivisor || welfareMemberCountForExit(form.elements.finalContributionMonth.value) || 1);
  const initialSettlement = memberExitSettlement(member.id, statementAsOf(), "", {
    finalContributionMonth: form.elements.finalContributionMonth.value,
    policy: form.elements.exitPolicy.value,
    contributionReturnAmount: existing?.contributionReturnAmount,
    interestSharePolicy: form.elements.interestSharePolicy.value,
    interestShareCutoff: form.elements.interestShareCutoff.value,
    interestShareDivisor: form.elements.interestShareDivisor.value,
    defaultDisposition: existing?.defaultDisposition,
    writeOffAmount: existing?.writeOffAmount
  });
  form.elements.contributionReturnAmount.value = Number(existing?.contributionReturnAmount ?? initialSettlement.contributionReturnEligible);
  form.elements.defaultDisposition.value = existing?.defaultDisposition || "Not declared";
  form.elements.writeOffAmount.value = Number(existing?.writeOffAmount || 0);
  form.elements.writeOffReason.value = existing?.writeOffReason || "";
  form.elements.cashPayoutStatus.value = existing?.cashPayoutStatus || "not-paid";
  form.elements.approvedBy.value = existing?.approvedBy || state.settings.memberExitApproval || "";
  form.elements.reference.value = existing?.reference || "";
  form.elements.notes.value = existing?.notes || "";
  qs("#memberExitTitle").textContent = existing ? "Review member exit" : "Record member exit";
  qs("#memberExitSubtitle").textContent = member.name;
  renderMemberExitAudit(member);
  refreshMemberExitSettlement();
  modal.hidden = false;
  if (window.lucide) lucide.createIcons();
  form.elements.finalContributionMonth.focus();
}

function closeMemberExit() {
  const modal = qs("#memberExitModal");
  const form = qs("#memberExitForm");
  if (!modal || !form) return;
  form.reset();
  modal.hidden = true;
}

async function saveMemberExit(form) {
  const data = new FormData(form);
  const member = state.members.find((item) => item.id === data.get("memberId"));
  if (!member) return;
  const finalMonth = data.get("finalContributionMonth");
  if (!finalMonth) {
    toast("Choose the final contribution month");
    return;
  }
  const settlementDate = data.get("settlementDate");
  if (!settlementDate) {
    toast("Choose the settlement date");
    return;
  }
  const effectiveMonth = effectiveExitMonth(finalMonth);
  const options = {
    finalContributionMonth: finalMonth,
    settlementDate,
    policy: data.get("exitPolicy"),
    contributionReturnAmount: Number(data.get("contributionReturnAmount") || 0),
    interestSharePolicy: data.get("interestSharePolicy"),
    interestShareCutoff: data.get("interestShareCutoff"),
    interestShareDivisor: Number(data.get("interestShareDivisor") || 0),
    defaultDisposition: data.get("defaultDisposition"),
    writeOffAmount: Number(data.get("writeOffAmount") || 0),
    writeOffReason: data.get("writeOffReason").trim(),
    cashPayoutStatus: data.get("cashPayoutStatus")
  };
  const settlement = memberExitSettlement(member.id, statementAsOf(), effectiveMonth, options);
  if (options.contributionReturnAmount > settlement.contributionReturnEligible) {
    toast("The contribution return cannot be more than the recorded monthly contributions allowed by the selected option");
    return;
  }
  if (options.writeOffAmount > Math.max(0, settlement.loanBalance - settlement.loanSetoff)) {
    toast("The write-off cannot exceed the loan balance after any contribution set-off");
    return;
  }
  const existing = memberExitRecord(member);
  const nextExit = {
    effectiveMonth,
    finalContributionMonth: finalMonth,
    settlementDate,
    reason: data.get("reason"),
    refundDecision: settlement.refundPolicy.label,
    refundAmount: settlement.cashPayout,
    contributionReturnAmount: settlement.contributionReturnAmount,
    loanSetoff: settlement.loanSetoff,
    cashPayout: settlement.cashPayout,
    cashPayoutStatus: options.cashPayoutStatus,
    interestSharePolicy: settlement.interestSharePolicy,
    interestShareCutoff: settlement.interestShareCutoff,
    interestShareAsOf: settlement.interestShareAsOf,
    individualInterestPaid: settlement.individualInterestPaid,
    interestShareDivisor: settlement.interestShareDivisor,
    interestReturnAmount: settlement.interestReturnAmount,
    registrationReturnAmount: 0,
    defaultDisposition: settlement.defaultDisposition,
    writeOffAmount: settlement.writeOffAmount,
    writeOffReason: options.writeOffReason,
    recoverableLoanBalance: settlement.recoverableLoanBalance,
    loanResolution: settlement.defaultDisposition,
    settlementScope: "welfare-only",
    approvedBy: data.get("approvedBy").trim(),
    reference: data.get("reference").trim(),
    notes: data.get("notes").trim(),
    policy: settlement.policy,
    recordedAt: existing?.recordedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  nextExit.history = appendExitAudit(existing, nextExit);
  member.exit = nextExit;
  member.active = false;
  member.membershipStatus = "exited";
  await saveState();
  closeMemberExit();
  render();
  qs("#statementMemberSelect").value = member.id;
  renderMemberStatement();
  toast("Member exit settlement saved; dashboard and report totals now reflect the approved dated settlement without changing financial transactions");
}

async function saveMemberExitPolicy(form) {
  const data = new FormData(form);
  state.settings.memberExitRefundPolicy = data.get("memberExitRefundPolicy");
  state.settings.memberExitNoticeMonths = Math.max(0, Number(data.get("memberExitNoticeMonths") || 0));
  state.settings.memberExitInterestSharePolicy = data.get("memberExitInterestSharePolicy");
  state.settings.memberExitInterestShareCutoff = data.get("memberExitInterestShareCutoff");
  state.settings.memberExitApproval = data.get("memberExitApproval").trim() || "Administrator approval";
  state.settings.memberExitClause = data.get("memberExitClause").trim();
  await saveState();
  renderMemberExitPolicy();
  toast("Member exit clause saved");
}

function loadStandardExitClause() {
  const form = qs("#memberExitPolicyForm");
  if (!form) return;
  form.elements.memberExitClause.value = standardExitClause(
    form.elements.memberExitRefundPolicy.value,
    form.elements.memberExitInterestSharePolicy.value,
    form.elements.memberExitInterestShareCutoff.value
  );
  renderMemberExitPolicyHint(form.elements.memberExitRefundPolicy.value);
  toast("Suggested exit clause loaded; review and save it for your group");
}

function openContributionDetail(entryId) {
  const entry = state.welfare.find((item) => item.id === entryId);
  if (!entry) return;
  const modal = qs("#contributionDetailModal");
  modal.dataset.entryId = entry.id;
  const month = entry.date.slice(0, 7);
  const monthStatus = entry.type === "monthly" ? contributionStatusForMonth(entry.memberId, month, statementAsOf()).status : "Recorded";
  qs("#contributionDetailBody").innerHTML = `
    <div><span>Member</span><strong>${escapeHtml(memberName(entry.memberId))}</strong></div>
    <div><span>Date</span><strong>${entry.date}</strong></div>
    <div><span>Month</span><strong>${monthName(month)}</strong></div>
    <div><span>Description</span><strong>${escapeHtml(labelFor(entry.type))}</strong></div>
    <div><span>Amount</span><strong>${money(entry.amount)}</strong></div>
    <div><span>Reference</span><strong>${escapeHtml(entry.note || entry.id)}</strong></div>
    <div><span>Status</span><strong>${monthStatus}</strong></div>
  `;
  modal.hidden = false;
  if (window.lucide) lucide.createIcons();
}

function closeContributionDetail() {
  const modal = qs("#contributionDetailModal");
  if (!modal) return;
  modal.hidden = true;
  modal.dataset.entryId = "";
}

function editContributionFromDetail() {
  const entryId = qs("#contributionDetailModal")?.dataset.entryId;
  closeContributionDetail();
  if (entryId) editWelfare(entryId);
}

function toast(message) {
  const box = qs("#toast");
  box.textContent = message;
  box.classList.add("show");
  window.setTimeout(() => box.classList.remove("show"), 2200);
}

function resetForm(form) {
  form.reset();
  hydrateDefaultDates();
}

function navigateTo(view) {
  const button = qs(`.nav-item[data-view='${view}']`);
  if (button) button.click();
}

async function exportBackup() {
  state.settings.lastBackupAt = new Date().toISOString();
  await api("/api/data", {
    method: "PUT",
    body: JSON.stringify(state)
  });
  const saved = await saveBackupFile(`merry-welfare-backup-${today()}.json`, JSON.stringify(backupPayload(), null, 2));
  render();
  if (saved !== false) toast("Backup exported");
}

async function saveBackupFile(filename, content) {
  const plugins = window.Capacitor?.Plugins;
  const Filesystem = plugins?.Filesystem;
  const Share = plugins?.Share;
  if (Filesystem && Share) {
    const encoded = btoa(unescape(encodeURIComponent(content)));
    const file = await Filesystem.writeFile({
      path: filename,
      data: encoded,
      directory: "CACHE"
    });
    await Share.share({
      title: "Merry Welfare backup",
      text: "Save or send this Merry Welfare backup file.",
      url: file.uri,
      dialogTitle: "Choose where to save backup"
    });
    return true;
  }
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{
          description: "JSON backup",
          accept: { "application/json": [".json"] }
        }]
      });
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
      return true;
    } catch (error) {
      if (error.name === "AbortError") {
        toast("Backup save cancelled");
        return false;
      }
      throw error;
    }
  }
  download(filename, content, "application/json");
  return true;
}

async function setChecklist(month, key, done) {
  state.settings.monthChecklist[month] ||= {};
  state.settings.monthChecklist[month][key] = done;
  await saveState();
  render();
}

async function archiveMember(memberId, active) {
  const member = state.members.find((item) => item.id === memberId);
  if (!member) return;
  member.active = active;
  member.membershipStatus = active ? "active" : "archived";
  await saveState();
  render();
  toast(active ? "Member restored" : "Member archived");
}

async function addMember(form) {
  const data = new FormData(form);
  const existingId = data.get("memberId");
  const existingMember = state.members.find((item) => item.id === existingId);
  const registered = data.get("registered") === "on";
  const member = {
    id: existingId || id("mem"),
    name: data.get("name").trim(),
    phone: data.get("phone").trim(),
    joined: data.get("joined"),
    registered,
    registrationMonth: registered ? data.get("registrationMonth") : "",
    contributionStartMonth: data.get("contributionStartMonth"),
    welfareMember: data.get("welfareMember") === "on",
    merryMember: data.get("welfareMember") === "on" || data.get("merryMember") === "on",
    active: existingMember?.active ?? true,
    membershipStatus: existingMember?.membershipStatus || "active",
    ...(existingMember?.exit ? { exit: { ...existingMember.exit } } : {})
  };
  if (existingId) {
    const index = state.members.findIndex((item) => item.id === existingId);
    state.members[index] = member;
  } else {
    state.members.push(member);
  }
  await saveState();
  resetForm(form);
  cancelMemberEdit();
  render();
  toast(existingId ? "Member updated" : "Member saved");
}

function editMember(memberId) {
  const member = state.members.find((item) => item.id === memberId);
  if (!member) return;
  normalizeMember(member);
  const form = qs("#memberForm");
  form.elements.memberId.value = member.id;
  form.elements.name.value = member.name;
  form.elements.phone.value = member.phone || "";
  form.elements.joined.value = member.joined;
  form.elements.registered.checked = Boolean(member.registered);
  form.elements.registrationMonth.value = member.registrationMonth || "";
  form.elements.contributionStartMonth.value = member.contributionStartMonth || "";
  form.elements.welfareMember.checked = Boolean(member.welfareMember);
  form.elements.merryMember.checked = Boolean(member.merryMember);
  syncRegistrationInputs();
  syncMemberGroupInputs();
  qs("#memberSubmitText").textContent = "Update member";
  qs("#cancelMemberEdit").classList.add("show");
  qs(".nav-item[data-view='members']").click();
}

function cancelMemberEdit() {
  const form = qs("#memberForm");
  form.elements.memberId.value = "";
  qs("#memberSubmitText").textContent = "Save member";
  qs("#cancelMemberEdit").classList.remove("show");
}

function syncMemberGroupInputs() {
  const form = qs("#memberForm");
  const welfare = form.elements.welfareMember;
  const merry = form.elements.merryMember;
  if (welfare.checked) merry.checked = true;
}

function syncRegistrationInputs() {
  const form = qs("#memberForm");
  const registered = form.elements.registered.checked;
  const label = qs("#registrationMonthLabel");
  form.elements.registrationMonth.disabled = !registered;
  form.elements.registrationMonth.required = registered;
  label.classList.toggle("muted-field", !registered);
  if (registered && !form.elements.registrationMonth.value) form.elements.registrationMonth.value = currentMonth();
  if (!registered) form.elements.registrationMonth.value = "";
}

function setFormMode(formSelector, hiddenName, idValue, submitSelector, submitText, cancelSelector) {
  const form = qs(formSelector);
  form.elements[hiddenName].value = idValue || "";
  qs(submitSelector).textContent = submitText;
  qs(cancelSelector).classList.toggle("show", Boolean(idValue));
}

function cancelWelfareEdit() {
  setFormMode("#welfareForm", "entryId", "", "#welfareSubmitText", "Add payment", "#cancelWelfareEdit");
}

function editWelfare(entryId) {
  const entry = state.welfare.find((item) => item.id === entryId);
  if (!entry) return;
  const form = qs("#welfareForm");
  form.elements.entryId.value = entry.id;
  form.elements.memberId.value = entry.memberId;
  form.elements.type.value = entry.type;
  form.elements.amount.value = entry.amount;
  form.elements.date.value = entry.date;
  form.elements.note.value = entry.note || "";
  qs("#welfareSubmitText").textContent = "Update payment";
  qs("#cancelWelfareEdit").classList.add("show");
  qs(".nav-item[data-view='welfare']").click();
}

function cancelLoanEdit() {
  setFormMode("#loanForm", "loanId", "", "#loanSubmitText", "Add loan", "#cancelLoanEdit");
}

function editLoan(loanId) {
  const loan = state.loans.find((item) => item.id === loanId);
  if (!loan) return;
  const form = qs("#loanForm");
  form.elements.loanId.value = loan.id;
  form.elements.memberId.value = loan.memberId;
  form.elements.type.value = loan.type || "standard";
  form.elements.interestRatePercent.value = Math.round(loanInterestRate(loan) * 1000) / 10;
  form.elements.principal.value = loan.principal;
  form.elements.transactionCost.value = loanTransactionCost(loan);
  form.elements.issued.value = loan.issued;
  form.elements.due.value = loan.due;
  form.elements.graceRequested.checked = Boolean(loan.graceRequested);
  form.elements.purpose.value = loan.purpose || "";
  form.elements.approvalInfo.value = loan.approvalInfo || "";
  form.elements.note.value = loan.note || "";
  syncLoanTypeRate();
  renderLoanReserve();
  qs("#loanSubmitText").textContent = "Update loan";
  qs("#cancelLoanEdit").classList.add("show");
  qs(".nav-item[data-view='loans']").click();
}

function cancelLoanPaymentEdit() {
  setFormMode("#loanPaymentForm", "paymentId", "", "#loanPaymentSubmitText", "Save payment", "#cancelLoanPaymentEdit");
  renderLoanPaymentAssist();
}

function cancelTransactionCostEdit() {
  setFormMode("#transactionCostForm", "costId", "", "#transactionCostSubmitText", "Save cost", "#cancelTransactionCostEdit");
}

function editLoanPayment(paymentId) {
  const payment = state.loanPayments.find((item) => item.id === paymentId);
  if (!payment) return;
  const form = qs("#loanPaymentForm");
  renderLoanPaymentOptions(payment.loanId);
  form.elements.paymentId.value = payment.id;
  form.elements.loanId.value = payment.loanId;
  form.elements.principalPaid.value = payment.principalPaid;
  form.elements.interestPaid.value = payment.interestPaid;
  form.elements.date.value = payment.date;
  form.elements.receivedAmount.value = Number(payment.principalPaid || 0) + Number(payment.interestPaid || 0);
  qs("#loanPaymentSubmitText").textContent = "Update payment";
  qs("#cancelLoanPaymentEdit").classList.add("show");
  renderLoanPaymentAssist();
  qs(".nav-item[data-view='loans']").click();
}

function prefillLoanSettlement(loanId) {
  const form = qs("#loanPaymentForm");
  const loan = state.loans.find((item) => item.id === loanId);
  if (!form || !loan) return;
  cancelLoanPaymentEdit();
  renderLoanPaymentOptions(loanId);
  form.elements.loanId.value = loanId;
  form.elements.date.value = today();
  const limits = loanPaymentLimits(loanId, "", form.elements.date.value);
  form.elements.principalPaid.value = limits.principalRemaining;
  form.elements.interestPaid.value = limits.interestRemaining;
  form.elements.receivedAmount.value = limits.totalRemaining;
  renderLoanPaymentAssist();
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function applyPartialLoanPayment() {
  const form = qs("#loanPaymentForm");
  const result = allocateLoanPayment(
    form.elements.loanId.value,
    form.elements.receivedAmount.value,
    form.elements.allocationOrder.value,
    form.elements.paymentId.value,
    form.elements.date.value || today()
  );
  if (!result) {
    toast("Choose a loan first");
    return;
  }
  form.elements.principalPaid.value = result.principalPaid;
  form.elements.interestPaid.value = result.interestPaid;
  renderLoanPaymentAssist();
  if (result.unallocated > 0) toast(`${money(result.unallocated)} is above the remaining loan balance and was not applied`);
}

function editTransactionCost(costId) {
  const cost = (state.transactionCosts || []).find((item) => item.id === costId);
  if (!cost) return;
  const form = qs("#transactionCostForm");
  form.elements.costId.value = cost.id;
  form.elements.memberId.value = cost.memberId;
  form.elements.amount.value = cost.amount;
  form.elements.date.value = cost.date;
  form.elements.status.value = transactionCostComputed(cost).pending > 0 ? "pending" : "paid";
  form.elements.note.value = cost.note || "";
  qs("#transactionCostSubmitText").textContent = "Update cost";
  qs("#cancelTransactionCostEdit").classList.add("show");
  qs(".nav-item[data-view='fees']").click();
}

function cancelMerryContributionEdit() {
  setFormMode("#merryContributionForm", "entryId", "", "#merryContributionSubmitText", "Add contribution", "#cancelMerryContributionEdit");
}

function editMerryContribution(entryId) {
  const entry = state.merryContributions.find((item) => item.id === entryId);
  if (!entry) return;
  const form = qs("#merryContributionForm");
  form.elements.entryId.value = entry.id;
  form.elements.memberId.value = entry.memberId;
  form.elements.amount.value = entry.amount;
  form.elements.month.value = entry.month;
  form.elements.required.checked = Boolean(entry.required);
  qs("#merryContributionSubmitText").textContent = "Update contribution";
  qs("#cancelMerryContributionEdit").classList.add("show");
  qs(".nav-item[data-view='merry']").click();
}

function cancelMerryPayoutEdit() {
  setFormMode("#merryPayoutForm", "entryId", "", "#merryPayoutSubmitText", "Save payout", "#cancelMerryPayoutEdit");
}

function editMerryPayout(entryId) {
  const entry = state.merryPayouts.find((item) => item.id === entryId);
  if (!entry) return;
  const form = qs("#merryPayoutForm");
  form.elements.entryId.value = entry.id;
  form.elements.memberId.value = entry.memberId;
  form.elements.amount.value = entry.amount;
  form.elements.month.value = entry.month;
  form.elements.order.value = entry.order || "";
  form.elements.reference.value = entry.reference || "";
  form.elements.note.value = entry.note || "";
  qs("#merryPayoutSubmitText").textContent = "Update payout";
  qs("#cancelMerryPayoutEdit").classList.add("show");
  qs(".nav-item[data-view='merry']").click();
}

async function addWelfare(form) {
  const data = new FormData(form);
  const entryId = data.get("entryId");
  const entry = {
    id: entryId || id("wel"),
    memberId: data.get("memberId"),
    type: data.get("type"),
    amount: Number(data.get("amount")),
    date: data.get("date"),
    note: data.get("note")
  };
  upsertById(state.welfare, entry);
  await saveState();
  resetForm(form);
  cancelWelfareEdit();
  render();
  toast(entryId ? "Welfare payment updated" : "Welfare payment recorded");
}

async function addLoan(form) {
  const data = new FormData(form);
  const loanId = data.get("loanId");
  state.settings.reservePercent = numberOr(data.get("reservePercent"), DEFAULT_RESERVE_PERCENT);
  state.settings.maxLendingPercent = numberOr(data.get("maxLendingPercent"), DEFAULT_MAX_LENDING_PERCENT);
  state.settings.maxMemberExposurePercent = numberOr(data.get("maxMemberExposurePercent"), DEFAULT_MAX_MEMBER_EXPOSURE_PERCENT);
  state.settings.maxIndividualLoanAmount = numberOr(data.get("maxIndividualLoanAmount"), DEFAULT_MAX_INDIVIDUAL_LOAN);
  const type = data.get("type") || "standard";
  const interestRate = type === "interestFree" ? 0 : Number(data.get("interestRatePercent")) / 100;
  const loan = {
    id: loanId || id("loan"),
    memberId: data.get("memberId"),
    type,
    interestRate,
    principal: Number(data.get("principal")),
    transactionCost: Number(data.get("transactionCost")),
    issued: data.get("issued"),
    due: data.get("due"),
    graceRequested: data.get("graceRequested") === "on",
    purpose: data.get("purpose"),
    approvalInfo: data.get("approvalInfo"),
    note: data.get("note")
  };
  const existingLoan = state.loans.find((item) => item.id === loanId);
  const reserve = reserveStatus(Math.max(0, loan.principal - Number(existingLoan?.principal || 0)));
  const decision = recommendedBorrowing(loan.memberId, loan.principal, loanId);
  if (decision.warnings.length && !confirm(`Loan has warnings:\n\n${decision.warnings.join("\n")}\n\nSave anyway?`)) {
    toast("Loan not saved");
    return;
  }
  upsertById(state.loans, loan);
  syncLoanTransactionCost(loan);
  await saveState();
  resetForm(form);
  cancelLoanEdit();
  render();
  if (reserve.below) toast(`Loan saved. Kit is below ${reserve.percent}% reserve by ${money(reserve.deficit)}`);
  else toast(loanId ? "Loan updated" : "Loan added");
}

async function deleteRecord(collectionName, recordId, label) {
  if (!confirm(`Delete this ${label}?`)) return;
  if (collectionName === "loanPayments") {
    const payment = state.loanPayments.find((item) => item.id === recordId);
    if (payment) appendExitRecoveryAudit(payment.loanId, "Exit recovery payment deleted", `${money(payment.principalPaid)} principal and ${money(payment.interestPaid)} interest dated ${payment.date} were removed.`);
  }
  if (collectionName === "members") {
    state.members = state.members.filter((item) => item.id !== recordId);
    state.welfare = state.welfare.filter((item) => item.memberId !== recordId);
    state.loans = state.loans.filter((item) => item.memberId !== recordId);
    state.loanPayments = state.loanPayments.filter((payment) => state.loans.some((loan) => loan.id === payment.loanId));
    state.transactionCosts = (state.transactionCosts || []).filter((item) => item.memberId !== recordId);
    state.transactionCostPayments = (state.transactionCostPayments || []).filter((payment) => state.transactionCosts.some((cost) => cost.id === payment.costId));
    state.merryContributions = state.merryContributions.filter((item) => item.memberId !== recordId);
    state.merryPayouts = state.merryPayouts.filter((item) => item.memberId !== recordId);
    state.merryObligations = state.merryObligations.filter((item) => item.memberId !== recordId && state.merryPayouts.some((payout) => payout.id === item.payoutId));
  } else if (collectionName === "loans") {
    state.loans = state.loans.filter((item) => item.id !== recordId);
    state.loanPayments = state.loanPayments.filter((payment) => payment.loanId !== recordId);
    state.loanFeePayments = (state.loanFeePayments || []).filter((payment) => payment.loanId !== recordId);
    state.transactionCosts = (state.transactionCosts || []).filter((cost) => cost.sourceLoanId !== recordId);
    state.transactionCostPayments = (state.transactionCostPayments || []).filter((payment) => state.transactionCosts.some((cost) => cost.id === payment.costId));
  } else if (collectionName === "transactionCosts") {
    state.transactionCosts = (state.transactionCosts || []).filter((item) => item.id !== recordId);
    state.transactionCostPayments = (state.transactionCostPayments || []).filter((payment) => payment.costId !== recordId);
  } else if (collectionName === "merryPayouts") {
    state.merryPayouts = state.merryPayouts.filter((item) => item.id !== recordId);
    state.merryObligations = state.merryObligations.filter((item) => item.payoutId !== recordId);
  } else {
    state[collectionName] = state[collectionName].filter((item) => item.id !== recordId);
  }
  if (collectionName === "members" || collectionName === "merryContributions") rebuildMerryObligations();
  await saveState();
  render();
  toast(`${titleCase(label)} deleted`);
}

async function addLoanPayment(form) {
  const data = new FormData(form);
  const paymentId = data.get("paymentId");
  const payment = {
    id: paymentId || id("pay"),
    loanId: data.get("loanId"),
    principalPaid: Number(data.get("principalPaid")),
    interestPaid: Number(data.get("interestPaid")),
    date: data.get("date")
  };
  const limits = loanPaymentLimits(payment.loanId, paymentId, payment.date);
  if (!limits) {
    toast("Choose a valid loan");
    return;
  }
  if (payment.principalPaid > limits.principalRemaining || payment.interestPaid > limits.interestRemaining) {
    toast("Payment is above the remaining principal or interest. Use the payment helper to apply the correct balance.");
    return;
  }
  upsertById(state.loanPayments, payment);
  appendExitRecoveryAudit(payment.loanId, paymentId ? "Exit recovery payment updated" : "Exit recovery payment recorded", `${money(payment.principalPaid)} principal and ${money(payment.interestPaid)} interest dated ${payment.date}.`);
  await saveState();
  resetForm(form);
  cancelLoanPaymentEdit();
  render();
  toast(paymentId ? "Loan payment updated" : "Loan payment recorded");
}

async function addTransactionCost(form) {
  const data = new FormData(form);
  const costId = data.get("costId");
  const cost = {
    id: costId || id("tc"),
    memberId: data.get("memberId"),
    amount: Number(data.get("amount")),
    date: data.get("date"),
    category: "Transaction cost",
    note: data.get("note")
  };
  state.transactionCosts ||= [];
  state.transactionCostPayments ||= [];
  upsertById(state.transactionCosts, cost);
  setTransactionCostPaid(cost.id, data.get("status") === "paid", cost.date);
  await saveState();
  resetForm(form);
  cancelTransactionCostEdit();
  render();
  toast(costId ? "Transaction cost updated" : "Transaction cost recorded");
}

function setTransactionCostPaid(costId, paid, date = today()) {
  const cost = (state.transactionCosts || []).find((item) => item.id === costId);
  if (!cost) return;
  state.transactionCostPayments ||= [];
  state.transactionCostPayments = state.transactionCostPayments.filter((payment) => payment.costId !== costId || payment.auto !== true);
  if (paid) {
    state.transactionCostPayments.push({
      id: id("tcp"),
      costId,
      amount: Number(cost.amount || 0),
      date,
      note: "Marked paid",
      auto: true
    });
  }
}

async function toggleTransactionCost(costId) {
  const cost = (state.transactionCosts || []).find((item) => item.id === costId);
  if (!cost) return;
  setTransactionCostPaid(costId, transactionCostComputed(cost).pending > 0, today());
  await saveState();
  render();
  toast(transactionCostComputed(cost).pending > 0 ? "Transaction cost pending" : "Transaction cost paid");
}

async function markMemberTransactionCostsPaid(memberId) {
  const filterMonth = qs("#feeFilterMonth")?.value || "";
  const costs = (state.transactionCosts || [])
    .filter((cost) => cost.memberId === memberId)
    .filter((cost) => !filterMonth || inMonth(cost.date, filterMonth))
    .filter((cost) => transactionCostComputed(cost).pending > 0);
  costs.forEach((cost) => setTransactionCostPaid(cost.id, true, today()));
  await saveState();
  render();
  toast(`${memberName(memberId)} costs marked paid`);
}

async function addMerryContribution(form) {
  const data = new FormData(form);
  const entryId = data.get("entryId");
  const entry = {
    id: entryId || id("mc"),
    memberId: data.get("memberId"),
    amount: Number(data.get("amount")),
    month: data.get("month"),
    required: data.get("required") === "on"
  };
  upsertById(state.merryContributions, entry);
  rebuildMerryObligations();
  await saveState();
  resetForm(form);
  cancelMerryContributionEdit();
  render();
  toast(entryId ? "Merry-go contribution updated" : "Merry-go contribution recorded");
}

async function addMerryPayout(form) {
  const data = new FormData(form);
  const entryId = data.get("entryId");
  const existing = state.merryPayouts.find((item) => item.id === entryId);
  const entry = {
    id: entryId || id("mp"),
    memberId: data.get("memberId"),
    amount: Number(data.get("amount")),
    month: data.get("month"),
    order: Number(data.get("order")) || "",
    note: data.get("note"),
    reference: data.get("reference"),
    batchId: existing?.batchId || ""
  };
  upsertById(state.merryPayouts, entry);
  rebuildMerryObligations();
  await saveState();
  resetForm(form);
  cancelMerryPayoutEdit();
  render();
  toast(entryId ? "Merry-go payout updated" : "Merry-go payout recorded");
}

async function addMerryPayoutBatch() {
  const month = qs("#merryBatchMonth").value;
  const referenceInput = qs("#merryBatchReference");
  const selectedOrders = qsa("[data-merry-batch-slot]:checked").map((input) => Number(input.dataset.merryBatchSlot));
  const slots = merryPayoutBatchPlan(selectedOrders);
  if (!month || !slots.length) {
    toast("Choose at least one unpaid payout position");
    return;
  }
  const entries = slots.map((slot) => {
    const amountInput = qs(`[data-merry-batch-amount='${slot.order}']`);
    return { slot, amount: Number(amountInput?.value || 0) };
  });
  if (entries.some((entry) => entry.amount <= 0)) {
    toast("Enter an amount for every selected payout position");
    return;
  }
  const batchId = id("mpb");
  const reference = referenceInput.value.trim() || `Batch ${month} #${slots.map((slot) => slot.order).join(", ")}`;
  entries.forEach(({ slot, amount }) => {
    state.merryPayouts.push({
      id: id("mp"),
      memberId: slot.member.id,
      amount,
      month,
      order: slot.order,
      reference,
      batchId,
      note: "Recorded in a combined payout batch"
    });
  });
  rebuildMerryObligations();
  await saveState();
  referenceInput.value = "";
  render();
  toast(`${entries.length} individual merry-go payouts recorded in one batch`);
}

function useNextMerryPayout() {
  const next = nextMerryPayoutSlot();
  if (!next) {
    toast("This merry-go cycle is complete");
    return;
  }
  const form = qs("#merryPayoutForm");
  form.elements.memberId.value = next.member.id;
  form.elements.order.value = next.order;
  form.elements.month.value = qs("#merryBatchMonth").value || qs("#reportMonth").value || currentMonth();
  form.elements.reference.value = "";
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function upsertById(collection, item) {
  const index = collection.findIndex((entry) => entry.id === item.id);
  if (index >= 0) collection[index] = item;
  else collection.push(item);
}

function syncMerryObligationsForPayout(payout) {
  state.merryObligations = state.merryObligations.filter((item) => item.payoutId !== payout.id);
  const receiverId = payout.memberId;
  const priorPayouts = state.merryPayouts
    .filter((entry) => entry.id !== payout.id && entry.memberId !== receiverId && entry.month <= payout.month)
    .sort((a, b) => a.month.localeCompare(b.month));
  priorPayouts.forEach((priorPayout) => {
    const expected = state.merryContributions
      .filter((entry) => entry.month === priorPayout.month && entry.memberId === receiverId)
      .reduce((total, entry) => total + Number(entry.amount || 0), 0);
    if (expected <= 0) return;
    state.merryObligations.push({
      id: id("mo"),
      payoutId: payout.id,
      priorPayoutId: priorPayout.id,
      memberId: priorPayout.memberId,
      month: payout.month,
      expected,
      source: "reciprocal-payout"
    });
  });
}

function rebuildMerryObligations() {
  state.merryObligations = [];
  state.merryPayouts.forEach(syncMerryObligationsForPayout);
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function constitutionDownloadText() {
  return state.settings?.constitutionText || constitutionTemplateText || "Group Constitution";
}

function asciiPdfText(value) {
  return String(value ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2022]/g, "-")
    .replace(/[\u2026]/g, "...")
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/[()\\]/g, (character) => `\\${character}`);
}

function wrapDocumentText(text, lineLength = 94) {
  return String(text || "").replace(/\r\n?/g, "\n").split("\n").flatMap((paragraph) => {
    if (!paragraph.trim()) return [""];
    const words = paragraph.trim().split(/\s+/);
    const lines = [];
    let line = "";
    words.forEach((word) => {
      if (line && `${line} ${word}`.length > lineLength) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    });
    if (line) lines.push(line);
    return lines;
  });
}

function buildConstitutionPdf(text) {
  const lines = wrapDocumentText(text).map(asciiPdfText);
  const perPage = 52;
  const pages = [];
  for (let index = 0; index < lines.length; index += perPage) pages.push(lines.slice(index, index + perPage));
  if (!pages.length) pages.push(["Group Constitution"]);
  const fontObject = 3;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + (index * 2)} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];
  pages.forEach((page, index) => {
    const pageObject = 4 + (index * 2);
    const contentObject = pageObject + 1;
    const stream = `BT\n/F1 9 Tf\n48 792 Td\n13 TL\n${page.map((line) => `(${line}) Tj\nT*`).join("\n")}\nET`;
    objects[pageObject - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${fontObject} 0 R >> >> /Contents ${contentObject} 0 R >>`;
    objects[contentObject - 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets[index + 1] = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

function concatBytes(parts) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  parts.forEach((part) => {
    output.set(part, offset);
    offset += part.length;
  });
  return output;
}

function uint16(value) {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
}

function uint32(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
  return bytes;
}

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let index = 0; index < bytes.length; index += 1) {
    crc ^= bytes[index];
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function zipStored(entries) {
  const encoder = new TextEncoder();
  const local = [];
  const central = [];
  let offset = 0;
  entries.forEach(({ name, content }) => {
    const nameBytes = encoder.encode(name);
    const contentBytes = content instanceof Uint8Array ? content : encoder.encode(content);
    const checksum = crc32(contentBytes);
    const localHeader = concatBytes([
      uint32(0x04034B50), uint16(20), uint16(0x0800), uint16(0), uint16(0), uint16(0),
      uint32(checksum), uint32(contentBytes.length), uint32(contentBytes.length), uint16(nameBytes.length), uint16(0), nameBytes
    ]);
    local.push(localHeader, contentBytes);
    central.push(concatBytes([
      uint32(0x02014B50), uint16(20), uint16(20), uint16(0x0800), uint16(0), uint16(0), uint16(0),
      uint32(checksum), uint32(contentBytes.length), uint32(contentBytes.length), uint16(nameBytes.length), uint16(0), uint16(0),
      uint16(0), uint16(0), uint32(0), uint32(offset), nameBytes
    ]));
    offset += localHeader.length + contentBytes.length;
  });
  const centralBytes = concatBytes(central);
  return concatBytes([
    ...local,
    centralBytes,
    uint32(0x06054B50), uint16(0), uint16(0), uint16(entries.length), uint16(entries.length), uint32(centralBytes.length), uint32(offset), uint16(0)
  ]);
}

function buildConstitutionDocx(text) {
  const body = String(text || "Group Constitution").replace(/\r\n?/g, "\n").split("\n")
    .map((line) => line.trim()
      ? `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`
      : "<w:p/>")
    .join("");
  const now = new Date().toISOString();
  return zipStored([
    { name: "[Content_Types].xml", content: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>` },
    { name: "_rels/.rels", content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { name: "word/document.xml", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>` },
    { name: "docProps/core.xml", content: `<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Patrick Juma and Hannahs Family Welfare Group Constitution</dc:title><dc:creator>Merry Welfare Manager</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>` },
    { name: "docProps/app.xml", content: `<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Merry Welfare Manager</Application></Properties>` }
  ]);
}

function downloadConstitutionPdf() {
  download("patrick-juma-hannahs-welfare-constitution.pdf", buildConstitutionPdf(constitutionDownloadText()), "application/pdf");
}

function downloadConstitutionDocx() {
  download("patrick-juma-hannahs-welfare-constitution.docx", buildConstitutionDocx(constitutionDownloadText()), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}

function toCsv(rows) {
  return rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
}

function escapeXml(value) {
  return String(value ?? "").replace(/[<>&'"]/g, (char) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    '"': "&quot;"
  })[char]);
}

function downloadExcel(filename, sheets) {
  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${sheets.map(({ name, rows }) => `<Worksheet ss:Name="${escapeXml(name).slice(0, 31)}"><Table>
${rows.map((row) => `<Row>${row.map((cell) => {
    const number = typeof cell === "number" && Number.isFinite(cell);
    return `<Cell><Data ss:Type="${number ? "Number" : "String"}">${escapeXml(cell)}</Data></Cell>`;
  }).join("")}</Row>`).join("\n")}
</Table></Worksheet>`).join("\n")}
</Workbook>`;
  download(filename, workbook, "application/vnd.ms-excel");
}

function exportWelfareCsv() {
  const rows = [["Date", "Member", "Type", "Amount", "Note"], ...state.welfare.map((entry) => [
    entry.date,
    memberName(entry.memberId),
    labelFor(entry.type),
    entry.amount,
    entry.note || ""
  ])];
  downloadExcel("welfare-ledger.xls", [{ name: "Welfare Ledger", rows }]);
}

function exportLoansCsv() {
  const rows = [["Member", "Issued", "Due", "Principal", "Interest", "M-Pesa cost", "Principal paid", "Interest paid", "M-Pesa cost paid", "Contract pending principal", "Contract pending interest", "Exit set-off", "Exit write-off", "Recoverable principal", "Recoverable interest", "Recoverable total", "Recovery status", "Late payment", "Paid off date"], ...state.loans.map((loan) => {
    const computed = loanComputed(loan);
    const recovery = loanRecoveryStatus(loan);
    return [
      memberName(loan.memberId),
      loan.issued,
      loan.due,
      loan.principal,
      computed.interest,
      computed.transactionCost,
      computed.paid.principal,
      computed.paid.interest,
      loanFeeComputed(loan).paid,
      computed.principalPending,
      computed.interestPending,
      recovery.balance.setoffReduction,
      recovery.balance.writeOffReduction,
      recovery.balance.principal,
      recovery.balance.interest,
      recovery.balance.totalPending,
      recovery.label,
      loanWasLate(loan) ? "Yes" : "No",
      loanPaidOffDate(loan)
    ];
  })];
  downloadExcel("loan-book.xls", [{ name: "Loan Book", rows }]);
}

function exportMerryCsv() {
  const rows = [["Month", "Member", "Record", "Amount", "Status"]];
  state.merryContributions.forEach((entry) => rows.push([entry.month, memberName(entry.memberId), "Contribution", entry.amount, entry.required ? "Required" : "Voluntary"]));
  state.merryPayouts.forEach((entry) => rows.push([entry.month, memberName(entry.memberId), "Payout", entry.amount, "Received"]));
  downloadExcel("merry-go-records.xls", [{ name: "Merry-go", rows }]);
}

function exportReportCsv() {
  const month = qs("#reportMonth").value;
  const welfare = welfareReport(month);
  const merry = merryReport(month);
  const value = welfareValueSummary(month);
  const costs = transactionCostSummary(monthEnd(month));
  const rows = [
    ["Report month", monthName(month), "", ""],
    ["Welfare", "Amount", "Merry-go", "Amount"],
    ["Opening estimated position", value.ledger.opening.estimatedPosition, "", ""],
    ["This month contributions", value.contributions, "", ""],
    ["Estimated position before new interest", value.subtotalBeforeInterest, "", ""],
    ["Interest on this month loans", value.newLoanInterest, "", ""],
    ["Closing estimated position", value.closingTotal, "", ""],
    ["Kit cash", value.ledger.closing.kitCash, "", ""],
    ["Money out principal", value.ledger.closing.pendingPrincipal, "", ""],
    ["Money out interest", value.ledger.closing.pendingInterest, "", ""],
    ["Registration", welfare.registration, "Contributions", merry.contributions],
    ["Monthly welfare", welfare.monthly, "Payouts", merry.payouts],
    ["Loans issued", welfare.loansGiven, "Pending contributors", merry.pendingCount],
    ["Normal 20% interest", welfare.interestExpected, "Pending amount", merry.pendingAmount],
    ["Current interest charged", welfare.currentInterestCharged, "", ""],
    ["Principal paid in report month", welfare.principalPaid, "", ""],
    ["Interest paid in report month", welfare.interestEarned, "", ""],
    ["Pending principal on report-month loans", welfare.pendingPrincipal, "", ""],
    ["Pending interest on report-month loans", welfare.pendingInterest, "", ""],
    ["Pending transaction costs", costs.pending, "", ""],
    ["Defaulted loans", welfare.defaulted, "", ""],
    ["Late-paid report-month loans", welfare.late, "", ""]
  ];
  const pendingRows = [["Member", "Area", "Details", "Pending"]];
  state.loans
    .filter((loan) => loan.issued <= monthEnd(month))
    .map((loan) => ({ loan, computed: loanComputed(loan, monthEnd(month)) }))
    .filter(({ computed }) => computed.totalPending > 0)
    .forEach(({ loan, computed }) => pendingRows.push([memberName(loan.memberId), "Welfare loan", computed.status, computed.totalPending]));
  merry.pendingRows.forEach((row) => pendingRows.push([memberName(row.memberId), "Merry-go", `${monthName(month)} required payout contribution`, row.pending]));
  costs.rows
    .filter(({ computed }) => computed.pending > 0)
    .forEach(({ cost, computed }) => pendingRows.push([memberName(cost.memberId), "Transaction cost", cost.note || cost.category || "Cost pending", computed.pending]));
  downloadExcel(`monthly-report-${month}.xls`, [
    { name: "Summary", rows },
    { name: "Pending", rows: pendingRows }
  ]);
}

function exportRangeReportCsv() {
  const start = qs("#rangeStartMonth").value;
  const end = qs("#rangeEndMonth").value;
  if (start > end) {
    toast("Choose a valid month range");
    return;
  }
  const report = rangeReport(start, end);
  const openingValue = report.openingWelfare.totalValue;
  const contributions = report.welfare.registration + report.welfare.monthly + report.welfare.other;
  const interestOnLoans = report.months.reduce((total, month) => total + welfareValueSummary(month).newLoanInterest, 0);
  const subtotalBeforeInterest = openingValue + contributions;
  const costs = transactionCostSummary(monthEnd(end));
  const rows = [
    ["Range", `${monthName(start)} to ${monthName(end)}`],
    ["Selected months", report.months.length],
    ["Opening estimated position", openingValue],
    ["Range contributions", contributions],
    ["Estimated position before new interest", subtotalBeforeInterest],
    ["Interest on range loans", interestOnLoans],
    ["Closing estimated position", report.closingWelfare.estimatedPosition],
    ["Closing kit cash", report.closingWelfare.kitCash],
    ["Money out principal", report.closingWelfare.pendingPrincipal],
    ["Money out interest", report.closingWelfare.pendingInterest],
    ["Cash received in range", report.welfare.totalWelfareIn],
    ["Loans given in range", report.welfare.principalOut],
    ["Exit settlements reducing welfare position", report.welfare.exitSettlementReduction],
    ["Total principal in", report.welfare.principalIn],
    ["Total interest in", report.welfare.interestIn],
    ["Total principal out", report.welfare.principalOut],
    ["Merry-go total in", report.totalMerryIn],
    ["Merry-go total out", report.totalMerryOut],
    ["Pending transaction costs", costs.pending],
    ["Combined total in", report.totalIn],
    ["Combined total out", report.totalOut],
    ["Combined net", report.net]
  ];
  const monthlyRows = [["Month", "Opening estimated position", "Contributions", "Subtotal", "New interest", "Closing estimated position", "Kit cash", "Money out principal", "Money out interest", "Merry-go in", "Merry-go out"]];
  report.months.forEach((month) => {
    const value = welfareValueSummary(month);
    const merry = merryReport(month);
    monthlyRows.push([
      monthName(month),
      value.ledger.opening.totalValue,
      value.contributions,
      value.subtotalBeforeInterest,
      value.newLoanInterest,
      value.closingTotal,
      value.ledger.closing.kitCash,
      value.ledger.closing.pendingPrincipal,
      value.ledger.closing.pendingInterest,
      merry.contributions,
      merry.payouts
    ]);
  });
  downloadExcel(`range-report-${start}-to-${end}.xls`, [
    { name: "Summary", rows },
    { name: "Monthly", rows: monthlyRows }
  ]);
}

async function importDataFile(file) {
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    state = { ...blankState(), ...imported };
    normalizeState();
    await ensureConstitutionText();
    await saveState();
    render();
    toast("JSON records imported");
  } catch {
    toast("Could not import that JSON file");
  }
}

async function handleAuth(form) {
  const data = new FormData(form);
  const username = data.get("username").trim();
  const password = data.get("password");
  const confirmPassword = data.get("confirmPassword");
  const setupMode = !authStatus.configured;
  if (setupMode && password !== confirmPassword) {
    toast("Passwords do not match");
    return;
  }
  try {
    await api(setupMode ? "/api/setup" : "/api/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });
    authStatus = await api("/api/session");
    await loadRecords();
    form.reset();
    hydrateDefaultDates();
    render();
    toast(setupMode ? "Login created" : "Logged in");
  } catch (error) {
    toast(error.message);
  }
}

function openChangeLogin() {
  const modal = qs("#changeLoginModal");
  const form = qs("#changeLoginForm");
  if (!modal || !form) return;
  form.reset();
  modal.hidden = false;
  form.elements.currentPassword.focus();
}

function closeChangeLogin() {
  const modal = qs("#changeLoginModal");
  const form = qs("#changeLoginForm");
  if (!modal || !form) return;
  form.reset();
  modal.hidden = true;
}

async function changeLogin(form) {
  const data = new FormData(form);
  const currentPassword = data.get("currentPassword");
  const username = data.get("username").trim();
  const password = data.get("password");
  const confirmPassword = data.get("confirmPassword");
  if (password !== confirmPassword) {
    toast("New passwords do not match");
    return;
  }
  try {
    await api("/api/change-login", {
      method: "POST",
      body: JSON.stringify({ currentPassword, username, password })
    });
    authStatus = await api("/api/session");
    state = blankState();
    closeChangeLogin();
    render();
    toast("Login changed. Please login again.");
  } catch (error) {
    toast(error.message);
  }
}

async function logout() {
  await api("/api/logout", { method: "POST" });
  authStatus = await api("/api/session");
  state = blankState();
  render();
  toast("Logged out");
}

function hydrateDefaultDates() {
  qsa("input[type='date']").forEach((input) => {
    if (input.name === "due" && input.closest("#loanForm")) return;
    if (!input.value) input.value = today();
  });
  qsa("input[type='month']").forEach((input) => {
    if (input.name === "contributionStartMonth" && input.closest("#memberForm")) return;
    if (!input.value) input.value = currentMonth();
  });
  const contributionStart = qs("#memberForm input[name='contributionStartMonth']");
  if (contributionStart && !contributionStart.value) contributionStart.value = defaultContributionStartMonth();
  const loanIssued = qs("#loanForm input[name='issued']");
  const loanDue = qs("#loanForm input[name='due']");
  if (loanIssued && loanDue) loanDue.value = daysAfter(loanIssued.value || today(), 30);
}

function bindEvents() {
  qs("#authForm").addEventListener("submit", (event) => {
    event.preventDefault();
    handleAuth(event.currentTarget);
  });

  qsa(".nav-item").forEach((button) => {
    button.addEventListener("click", () => {
      qsa(".nav-item").forEach((item) => item.classList.remove("active"));
      qsa(".view").forEach((view) => view.classList.remove("active"));
      qsa(`.nav-item[data-view='${button.dataset.view}']`).forEach((item) => item.classList.add("active"));
      qs(`#${button.dataset.view}`).classList.add("active");
      qs("#viewTitle").textContent = button.textContent.trim();
    });
  });
  qsa("[data-quick-view]").forEach((button) => button.addEventListener("click", () => navigateTo(button.dataset.quickView)));
  qs("#kpiPeriodControls").addEventListener("click", (event) => {
    const button = event.target.closest("[data-kpi-period]");
    if (!button) return;
    selectedKpiPeriod = button.dataset.kpiPeriod;
    renderDashboard(qs("#reportMonth").value || currentMonth());
    if (window.lucide) lucide.createIcons();
  });
  qs("#financialAlerts").addEventListener("click", (event) => {
    const button = event.target.closest("[data-alert-target]");
    if (button) navigateTo(button.dataset.alertTarget);
  });

  qs("#memberForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await addMember(event.currentTarget);
  });
  qs("#cancelMemberEdit").addEventListener("click", () => {
    qs("#memberForm").reset();
    hydrateDefaultDates();
    syncRegistrationInputs();
    cancelMemberEdit();
  });
  qs("#memberForm input[name='registered']").addEventListener("change", syncRegistrationInputs);
  qs("#memberForm input[name='welfareMember']").addEventListener("change", syncMemberGroupInputs);
  qs("#memberForm input[name='merryMember']").addEventListener("change", syncMemberGroupInputs);
  qs("#memberExitPolicyForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveMemberExitPolicy(event.currentTarget);
  });
  qs("#memberExitPolicyForm select[name='memberExitRefundPolicy']").addEventListener("change", (event) => {
    renderMemberExitPolicyHint(event.currentTarget.value);
  });
  qs("#memberExitPolicyForm select[name='memberExitInterestSharePolicy']").addEventListener("change", () => {
    renderMemberExitPolicyHint(qs("#memberExitPolicyForm select[name='memberExitRefundPolicy']").value);
  });
  qs("#memberExitPolicyForm select[name='memberExitInterestShareCutoff']").addEventListener("change", () => {
    renderMemberExitPolicyHint(qs("#memberExitPolicyForm select[name='memberExitRefundPolicy']").value);
  });
  qs("#loadStandardExitClause").addEventListener("click", loadStandardExitClause);
  qs("#membersTable").addEventListener("click", (event) => {
    const statementButton = event.target.closest("[data-open-member-statement]");
    const editButton = event.target.closest("[data-edit-member]");
    const exitButton = event.target.closest("[data-open-member-exit]");
    const archiveButton = event.target.closest("[data-archive-member]");
    const restoreButton = event.target.closest("[data-restore-member]");
    if (statementButton) openMemberStatement(statementButton.dataset.openMemberStatement);
    if (editButton) editMember(editButton.dataset.editMember);
    if (exitButton) openMemberExit(exitButton.dataset.openMemberExit);
    if (archiveButton) archiveMember(archiveButton.dataset.archiveMember, false);
    if (restoreButton) archiveMember(restoreButton.dataset.restoreMember, true);
  });
  qs("#exitedMembersTable").addEventListener("click", (event) => {
    const statementButton = event.target.closest("[data-open-member-statement]");
    const exitButton = event.target.closest("[data-open-member-exit]");
    const recoveryButton = event.target.closest("[data-record-exit-recovery]");
    if (statementButton) openMemberStatement(statementButton.dataset.openMemberStatement);
    if (exitButton) openMemberExit(exitButton.dataset.openMemberExit);
    if (recoveryButton) startExitRecovery(recoveryButton.dataset.recordExitRecovery);
  });
  qs("#memberSearch").addEventListener("input", renderMembers);
  qs("#toggleMembersList").addEventListener("click", () => {
    setMembersListCollapsed(!state.settings.membersListCollapsed);
  });
  qs("#allContributionYear").addEventListener("change", () => renderAllContributionRegister(qs("#reportMonth").value || currentMonth()));
  qs("#allContributionMonth").addEventListener("change", () => renderAllContributionRegister(qs("#reportMonth").value || currentMonth()));
  qs("#toggleContributionYearGrid").addEventListener("click", () => {
    contributionYearGridVisible = !contributionYearGridVisible;
    renderAllContributionRegister(qs("#reportMonth").value || currentMonth());
    if (window.lucide) lucide.createIcons();
  });
  qs("#allContributionPanel").addEventListener("click", (event) => {
    const row = event.target.closest("[data-open-member-statement]");
    if (row) openMemberStatement(row.dataset.openMemberStatement);
  });
  qs("#statementMemberSelect").addEventListener("change", renderMemberStatement);
  qs("#statementYearFilter").addEventListener("change", renderMemberStatement);
  qs("#statementMonthFilter").addEventListener("change", renderMemberStatement);
  qs("#memberProfileSummary").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-save-contribution-start]");
    if (button) await updateStatementContributionStart(button.dataset.saveContributionStart);
    const exitButton = event.target.closest("[data-open-member-exit]");
    if (exitButton) openMemberExit(exitButton.dataset.openMemberExit);
  });
  qs("#memberExitForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveMemberExit(event.currentTarget);
  });
  qs("#memberExitForm input[name='finalContributionMonth']").addEventListener("change", refreshMemberExitSettlement);
  qs("#memberExitForm select[name='exitPolicy']").addEventListener("change", (event) => applyMemberExitPolicy(event.currentTarget.form));
  qs("#memberExitForm input[name='contributionReturnAmount']").addEventListener("input", refreshMemberExitSettlement);
  qs("#memberExitForm select[name='interestSharePolicy']").addEventListener("change", (event) => applyMemberExitInterestPolicy(event.currentTarget.form));
  qs("#memberExitForm select[name='interestShareCutoff']").addEventListener("change", refreshMemberExitSettlement);
  qs("#memberExitForm input[name='interestShareDivisor']").addEventListener("input", refreshMemberExitSettlement);
  qs("#memberExitForm select[name='defaultDisposition']").addEventListener("change", (event) => applyMemberExitDefaultDisposition(event.currentTarget.form));
  qs("#memberExitForm input[name='writeOffAmount']").addEventListener("input", refreshMemberExitSettlement);
  qs("#memberExitForm input[name='settlementDate']").addEventListener("change", refreshMemberExitSettlement);
  qs("#memberExitForm select[name='cashPayoutStatus']").addEventListener("change", refreshMemberExitSettlement);
  qs("#closeMemberExit").addEventListener("click", closeMemberExit);
  qs("#cancelMemberExit").addEventListener("click", closeMemberExit);
  qs("#memberStatementTable").addEventListener("click", (event) => {
    const row = event.target.closest("[data-contribution-detail]");
    if (row) openContributionDetail(row.dataset.contributionDetail);
  });
  qs("#showArchivedMembers").addEventListener("change", async (event) => {
    state.settings.showArchivedMembers = event.currentTarget.checked;
    await saveState();
    renderMembers();
  });
  qs("#welfareForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await addWelfare(event.currentTarget);
  });
  qs("#cancelWelfareEdit").addEventListener("click", () => {
    qs("#welfareForm").reset();
    hydrateDefaultDates();
    cancelWelfareEdit();
  });
  qs("#welfareTable").addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-welfare]");
    const deleteButton = event.target.closest("[data-delete-welfare]");
    if (editButton) editWelfare(editButton.dataset.editWelfare);
    if (deleteButton) deleteRecord("welfare", deleteButton.dataset.deleteWelfare, "welfare entry");
  });
  qs("#welfareFilterMonth").addEventListener("change", renderWelfare);
  qs("#welfareSearch").addEventListener("input", renderWelfare);
  qs("#clearWelfareFilter").addEventListener("click", () => {
    qs("#welfareFilterMonth").value = "";
    renderWelfare();
  });
  qs("#loanForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await addLoan(event.currentTarget);
  });
  qs("#cancelLoanEdit").addEventListener("click", () => {
    qs("#loanForm").reset();
    hydrateDefaultDates();
    syncLoanTypeRate();
    cancelLoanEdit();
    renderLoanReserve();
  });
  qs("#loanPaymentForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await addLoanPayment(event.currentTarget);
  });
  qs("#loanPaymentForm select[name='loanId']").addEventListener("change", renderLoanPaymentAssist);
  qs("#loanPaymentForm input[name='date']").addEventListener("change", renderLoanPaymentAssist);
  qs("#applyPartialLoanPayment").addEventListener("click", applyPartialLoanPayment);
  qs("#settleSelectedLoan").addEventListener("click", () => {
    const loanId = qs("#loanPaymentForm").elements.loanId.value;
    if (!loanId) {
      toast("Choose a loan first");
      return;
    }
    prefillLoanSettlement(loanId);
  });
  qs("#cancelLoanPaymentEdit").addEventListener("click", () => {
    qs("#loanPaymentForm").reset();
    hydrateDefaultDates();
    cancelLoanPaymentEdit();
  });
  qs("#transactionCostForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await addTransactionCost(event.currentTarget);
  });
  qs("#cancelTransactionCostEdit").addEventListener("click", () => {
    qs("#transactionCostForm").reset();
    hydrateDefaultDates();
    cancelTransactionCostEdit();
  });
  qs("#loansTable").addEventListener("click", (event) => {
    const settleButton = event.target.closest("[data-settle-loan]");
    const editButton = event.target.closest("[data-edit-loan]");
    const deleteButton = event.target.closest("[data-delete-loan]");
    if (settleButton) prefillLoanSettlement(settleButton.dataset.settleLoan);
    if (editButton) editLoan(editButton.dataset.editLoan);
    if (deleteButton) deleteRecord("loans", deleteButton.dataset.deleteLoan, "loan and its payments");
  });
  qs("#loanPaymentsTable").addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-loan-payment]");
    const deleteButton = event.target.closest("[data-delete-loan-payment]");
    if (editButton) editLoanPayment(editButton.dataset.editLoanPayment);
    if (deleteButton) deleteRecord("loanPayments", deleteButton.dataset.deleteLoanPayment, "loan payment");
  });
  qs("#loanFilterMonth").addEventListener("change", renderLoans);
  qs("#loanSearch").addEventListener("input", renderLoans);
  qs("#clearLoanFilter").addEventListener("click", () => {
    qs("#loanFilterMonth").value = "";
    renderLoans();
  });
  qs("#feeFilterMonth").addEventListener("change", renderFees);
  qs("#feeMemberFilter").addEventListener("change", renderFees);
  qs("#feeSearch").addEventListener("input", renderFees);
  qs("#clearFeeFilter").addEventListener("click", () => {
    qs("#feeFilterMonth").value = "";
    qs("#feeMemberFilter").value = "";
    renderFees();
  });
  qs("#feeTable").addEventListener("click", (event) => {
    const toggleButton = event.target.closest("[data-toggle-cost]");
    const editButton = event.target.closest("[data-edit-cost]");
    const deleteButton = event.target.closest("[data-delete-cost]");
    if (toggleButton) toggleTransactionCost(toggleButton.dataset.toggleCost);
    if (editButton) editTransactionCost(editButton.dataset.editCost);
    if (deleteButton) deleteRecord("transactionCosts", deleteButton.dataset.deleteCost, "transaction cost");
  });
  qs("#feePaymentsTable").addEventListener("click", (event) => {
    const payButton = event.target.closest("[data-pay-member-costs]");
    if (payButton) markMemberTransactionCostsPaid(payButton.dataset.payMemberCosts);
  });
  qs("#merryContributionForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await addMerryContribution(event.currentTarget);
  });
  qs("#cancelMerryContributionEdit").addEventListener("click", () => {
    qs("#merryContributionForm").reset();
    hydrateDefaultDates();
    cancelMerryContributionEdit();
  });
  qs("#merryPayoutForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await addMerryPayout(event.currentTarget);
  });
  qs("#cancelMerryPayoutEdit").addEventListener("click", () => {
    qs("#merryPayoutForm").reset();
    hydrateDefaultDates();
    cancelMerryPayoutEdit();
  });
  qs("#useNextMerryPayout").addEventListener("click", useNextMerryPayout);
  qs("#saveMerryPayoutBatch").addEventListener("click", addMerryPayoutBatch);
  qs("#merryTable").addEventListener("click", (event) => {
    const contributionButton = event.target.closest("[data-edit-merry-contribution]");
    const payoutButton = event.target.closest("[data-edit-merry-payout]");
    const deleteContributionButton = event.target.closest("[data-delete-merry-contribution]");
    const deletePayoutButton = event.target.closest("[data-delete-merry-payout]");
    if (contributionButton) editMerryContribution(contributionButton.dataset.editMerryContribution);
    if (payoutButton) editMerryPayout(payoutButton.dataset.editMerryPayout);
    if (deleteContributionButton) deleteRecord("merryContributions", deleteContributionButton.dataset.deleteMerryContribution, "merry-go contribution");
    if (deletePayoutButton) deleteRecord("merryPayouts", deletePayoutButton.dataset.deleteMerryPayout, "merry-go payout");
  });
  qs("#merryFilterMonth").addEventListener("change", renderMerry);
  qs("#merrySearch").addEventListener("input", renderMerry);
  qs("#clearMerryFilter").addEventListener("click", () => {
    qs("#merryFilterMonth").value = "";
    renderMerry();
  });
  qs("#merryOrderForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveMerryOrder(event.currentTarget);
  });
  qs("#startMerryCycle").addEventListener("click", startNewMerryCycle);

  qs("#reportMonth").addEventListener("change", () => render());
  qs("#monthChecklist").addEventListener("change", async (event) => {
    const input = event.target.closest("[data-checklist]");
    if (input) await setChecklist(qs("#reportMonth").value || currentMonth(), input.dataset.checklist, input.checked);
  });
  qs("#rangeStartMonth").addEventListener("change", renderRangeReport);
  qs("#rangeEndMonth").addEventListener("change", renderRangeReport);
  qs("#loanForm input[name='issued']").addEventListener("change", (event) => {
    qs("#loanForm input[name='due']").value = daysAfter(event.currentTarget.value, 30);
  });
  qs("#loanForm select[name='memberId']").addEventListener("change", renderLoanReserve);
  qs("#loanForm select[name='type']").addEventListener("change", () => {
    syncLoanTypeRate();
    renderLoanReserve();
  });
  qs("#loanForm input[name='interestRatePercent']").addEventListener("input", renderLoanReserve);
  qs("#loanForm input[name='principal']").addEventListener("input", (event) => {
    qs("#loanForm input[name='transactionCost']").value = mpesaSendCost(event.currentTarget.value);
    renderLoanReserve();
  });
  qs("#loanForm input[name='transactionCost']").addEventListener("input", renderLoanReserve);
  ["reservePercent", "maxLendingPercent", "maxMemberExposurePercent", "maxIndividualLoanAmount"].forEach((name) => {
    qs(`#loanForm input[name='${name}']`).addEventListener("input", (event) => {
      state.settings[name] = numberOr(event.currentTarget.value, groupLendingSettings()[name]);
      renderLoanReserve();
    });
  });
  ["reservePercent", "maxLendingPercent", "maxMemberExposurePercent", "maxIndividualLoanAmount"].forEach((name) => {
    qs(`#loanForm input[name='${name}']`).addEventListener("change", async () => {
      state.settings.reservePercent = numberOr(qs("#loanForm input[name='reservePercent']").value, DEFAULT_RESERVE_PERCENT);
      state.settings.maxLendingPercent = numberOr(qs("#loanForm input[name='maxLendingPercent']").value, DEFAULT_MAX_LENDING_PERCENT);
      state.settings.maxMemberExposurePercent = numberOr(qs("#loanForm input[name='maxMemberExposurePercent']").value, DEFAULT_MAX_MEMBER_EXPOSURE_PERCENT);
      state.settings.maxIndividualLoanAmount = numberOr(qs("#loanForm input[name='maxIndividualLoanAmount']").value, DEFAULT_MAX_INDIVIDUAL_LOAN);
      await saveState();
      renderLoanReserve();
      toast("Loan protection settings saved");
    });
  });

  qs("#exportData").addEventListener("click", exportBackup);
  qs("#backupExport").addEventListener("click", exportBackup);
  qs("#backupImport").addEventListener("click", () => qs("#importDataFile").click());
  qs("#importDataButton").addEventListener("click", () => qs("#importDataFile").click());
  qs("#importDataFile").addEventListener("change", async (event) => {
    await importDataFile(event.currentTarget.files[0]);
    event.currentTarget.value = "";
  });
  qs("#constitutionForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveConstitution(event.currentTarget);
  });
  qs("#editConstitution").addEventListener("click", () => {
    constitutionEditing = !constitutionEditing;
    renderConstitution();
    if (constitutionEditing) qs("#constitutionForm textarea").focus();
  });
  qs("#restoreConstitution").addEventListener("click", restoreBuiltInConstitution);
  qs("#downloadConstitutionPdf").addEventListener("click", downloadConstitutionPdf);
  qs("#downloadConstitutionDocx").addEventListener("click", downloadConstitutionDocx);
  qs("#exportWelfareCsv").addEventListener("click", exportWelfareCsv);
  qs("#exportLoansCsv").addEventListener("click", exportLoansCsv);
  qs("#exportMerryCsv").addEventListener("click", exportMerryCsv);
  qs("#exportReportCsv").addEventListener("click", exportReportCsv);
  qs("#exportRangeReportCsv").addEventListener("click", exportRangeReportCsv);
  qs("#changeLogin").addEventListener("click", openChangeLogin);
  qs("#moreChangeLogin").addEventListener("click", openChangeLogin);
  qs("#changeLoginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await changeLogin(event.currentTarget);
  });
  qs("#closeChangeLogin").addEventListener("click", closeChangeLogin);
  qs("#cancelChangeLogin").addEventListener("click", closeChangeLogin);
  qs("#changeLoginModal").addEventListener("click", (event) => {
    if (event.target.id === "changeLoginModal") closeChangeLogin();
  });
  qs("#closeContributionDetail").addEventListener("click", closeContributionDetail);
  qs("#cancelContributionDetail").addEventListener("click", closeContributionDetail);
  qs("#editContributionDetail").addEventListener("click", editContributionFromDetail);
  qs("#contributionDetailModal").addEventListener("click", (event) => {
    if (event.target.id === "contributionDetailModal") closeContributionDetail();
  });
  qs("#logout").addEventListener("click", logout);
}

async function boot() {
  hydrateDefaultDates();
  bindEvents();
  syncRegistrationInputs();
  authStatus = await api("/api/session");
  if (authStatus.authenticated) await loadRecords();
  render();
  registerServiceWorker();
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

if (window.__MW_SKIP_BOOT__) {
  window.__MW_TESTS__ = {
    blankState,
    setState(records) {
      state = { ...blankState(), ...records };
      normalizeState();
    },
    getState: () => state,
    baseInterest,
    loanInterestRate,
    loanInterestAmount,
    loanComputed,
    loanWasLate,
    loanDefaultStatus,
    memberCreditScore,
    memberLoanEligibility,
    memberDefaultReduction,
    recordedMonthlyContributions,
    scoreBandFor,
    recommendedBorrowing,
    groupLendingStatus,
    financialKpis,
    financialAlerts,
    monthFinancialMovement,
    financialReconciliation,
    financialDataQualityWarnings,
    kpiPeriodMonths,
    allMemberContributionRegister,
    allMemberContributionMonthMatrix,
    welfareReport,
    welfarePositionAsAt,
    exitFinancialAdjustment,
    exitSettlementAdjustmentsAsAt,
    adjustedLoanBalancesAsAt,
    adjustedLoanBalance,
    memberExitRecovery,
    loanRecoveryStatus,
    exitAuditChanges,
    rangeReport,
    contributionStatusForMonth,
    contributionRequiredMonths,
    memberContributionStatement,
    memberMerryOutstanding,
    memberExitContributionDeficit,
    memberExitSettlement,
    membershipStatus,
    exitPolicyDetails,
    exitPolicyReturnsMonthlyContributions,
    exitPolicyUsesDebtSetoff,
    exitInterestSharePolicyDetails,
    exitInterestCutoffDetails,
    exitInterestShare,
    welfareMemberCountForExit,
    memberPaidLoanInterest,
    standardExitClause,
    finalContributionMonth,
    effectiveExitMonth,
    refundableMonthlyContributions,
    transactionCostComputed,
    transactionCostSummary,
    loanPaymentLimits,
    allocateLoanPayment,
    merryPayoutSlots,
    nextMerryPayoutSlot,
    merryPayoutBatchPlan,
    backupPayload,
    monthEnd,
    defaultContributionStartMonth,
    buildConstitutionPdf,
    buildConstitutionDocx
  };
} else {
  boot().catch((error) => {
    document.body.innerHTML = `<main class="boot-error"><h1>App could not start</h1><p>${escapeHtml(error.message)}</p><p>If you are using the desktop backend, start it with <code>npm start</code>, then open <code>http://127.0.0.1:4173</code>. The Android app saves directly on the phone.</p></main>`;
  });
}

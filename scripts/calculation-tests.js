const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

const sandbox = {
  console,
  TextEncoder,
  Date,
  Math,
  setTimeout() {},
  btoa: (value) => Buffer.from(value, "binary").toString("base64"),
  unescape,
  encodeURIComponent,
  location: { protocol: "http:", hostname: "127.0.0.1", port: "4173" },
  navigator: {},
  localStorage: {
    getItem() { return null; },
    setItem() {},
    removeItem() {}
  },
  window: {
    __MW_SKIP_BOOT__: true,
    crypto: { subtle: null },
    setTimeout() {}
  },
  document: {
    querySelector() { return null; },
    querySelectorAll() { return []; }
  }
};
sandbox.window.window = sandbox.window;
sandbox.window.location = sandbox.location;
sandbox.window.navigator = sandbox.navigator;
sandbox.window.localStorage = sandbox.localStorage;

vm.createContext(sandbox);
vm.runInContext(appSource, sandbox, { filename: "app.js" });

const app = sandbox.window.__MW_TESTS__;

assert.equal(app.defaultContributionStartMonth(), `${new Date().getFullYear()}-03`, "New member contribution start month should default to March");

function setState(records) {
  app.setState({
    ...app.blankState(),
    ...records,
    settings: {
      ...app.blankState().settings,
      ...(records.settings || {})
    }
  });
}

setState({
  members: [{ id: "m1", name: "Member One", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true }],
  loans: [{ id: "l1", memberId: "m1", issued: "2026-03-10", due: "2026-04-10", principal: 10000, transactionCost: 90 }]
});
assert.equal(app.baseInterest(10000), 2000);
assert.equal(app.loanComputed(app.getState().loans[0], "2026-03-31").status, "Open");
assert.equal(app.welfareReport("2026-03").defaulted, 0, "March report must not default an April-due loan");
assert.equal(app.welfareReport("2026-05").defaulted, 1, "May report should default the same unpaid loan");

setState({
  members: [{ id: "m1", name: "Member One", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true }],
  welfare: [{ id: "w1", memberId: "m1", type: "monthly", amount: 500, date: "2026-03-01" }],
  loans: [{ id: "l1", memberId: "m1", issued: "2026-03-10", due: "2026-04-10", principal: 10000, transactionCost: 90 }],
  loanPayments: [{ id: "p1", loanId: "l1", principalPaid: 4000, interestPaid: 1000, date: "2026-03-20" }],
  transactionCosts: [{ id: "loan-cost-l1", memberId: "m1", amount: 90, date: "2026-03-10", category: "Loan M-Pesa send cost", sourceLoanId: "l1" }],
  transactionCostPayments: [{ id: "cp1", costId: "loan-cost-l1", amount: 40, date: "2026-03-20" }]
});
assert.equal(app.loanComputed(app.getState().loans[0], "2026-03-31").principalPending, 6000);
assert.equal(app.loanComputed(app.getState().loans[0], "2026-03-31").interestPending, 1000);
assert.equal(app.transactionCostSummary("2026-03-31").pending, 50);

const range = app.rangeReport("2026-03", "2026-03");
assert.equal(range.welfare.totalWelfareIn, 5500);
assert.equal(range.welfare.totalWelfareOut, 10000);
assert.equal(range.closingWelfare.kitCash, -4500);
assert.equal(range.closingWelfare.estimatedPosition, 2500);

setState({
  settings: {
    lastAutoBackupAt: "2026-03-01T00:00:00.000Z",
    autoBackups: [{ id: "backup-old", data: { nested: true } }]
  }
});
assert.equal(app.backupPayload().settings.autoBackups.length, 0);

setState({
  members: [
    { id: "many", name: "Many Contributions", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true },
    { id: "none", name: "No Contributions", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true },
    { id: "mixed", name: "Mixed Member", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true }
  ],
  welfare: [
    { id: "w-many-jan", memberId: "many", type: "monthly", amount: 500, date: "2026-01-05", note: "JAN001" },
    { id: "w-many-feb", memberId: "many", type: "monthly", amount: 500, date: "2026-02-05", note: "FEB001" },
    { id: "w-many-mar", memberId: "many", type: "monthly", amount: 500, date: "2026-03-05", note: "MAR001" },
    { id: "w-mixed-jan", memberId: "mixed", type: "monthly", amount: 500, date: "2026-01-08", note: "JANMIX" },
    { id: "w-mixed-feb-a", memberId: "mixed", type: "monthly", amount: 200, date: "2026-02-08", note: "FEBPART" },
    { id: "w-mixed-reg", memberId: "mixed", type: "registration", amount: 1000, date: "2026-01-01", note: "REGMIX" },
    { id: "w-mixed-other", memberId: "mixed", type: "other", amount: 300, date: "2025-12-30", note: "OLD" }
  ],
  loans: [{ id: "loan-mixed", memberId: "mixed", issued: "2026-03-10", due: "2026-04-10", principal: 10000, transactionCost: 90 }],
  loanPayments: [{ id: "pay-mixed", loanId: "loan-mixed", principalPaid: 2500, interestPaid: 1000, date: "2026-03-20" }],
  transactionCosts: [{ id: "loan-cost-loan-mixed", memberId: "mixed", amount: 90, date: "2026-03-10", category: "Loan M-Pesa send cost", sourceLoanId: "loan-mixed" }],
  transactionCostPayments: [{ id: "cost-pay-mixed", costId: "loan-cost-loan-mixed", amount: 40, date: "2026-03-20" }]
});

const manyStatement = app.memberContributionStatement("many", {}, "2026-03-31");
assert.equal(manyStatement.summary.totalWelfareContributions, 1500);
assert.equal(manyStatement.summary.monthsContributed, 3);
assert.equal(manyStatement.summary.missedMonths, 0);
assert.equal(manyStatement.summary.partialMonths, 0);

const noneStatement = app.memberContributionStatement("none", {}, "2026-03-31");
assert.equal(noneStatement.summary.totalWelfareContributions, 0);
assert.equal(noneStatement.summary.monthsContributed, 0);
assert.equal(noneStatement.summary.missedMonths, 3);

const mixedStatement = app.memberContributionStatement("mixed", {}, "2026-03-31");
assert.equal(mixedStatement.summary.monthsContributed, 1);
assert.equal(mixedStatement.summary.partialMonths, 1);
assert.equal(mixedStatement.summary.missedMonths, 1);
assert.equal(app.contributionStatusForMonth("mixed", "2026-02", "2026-03-31").status, "Partial");
assert.equal(app.contributionStatusForMonth("mixed", "2026-03", "2026-03-31").status, "Missed");
assert.equal(mixedStatement.summary.totalLoansReceived, 10000);
assert.equal(mixedStatement.summary.totalPrincipalRepaid, 2500);
assert.equal(mixedStatement.summary.totalInterestPaid, 1000);
assert.equal(mixedStatement.summary.currentLoanBalance, 8500);
assert.equal(mixedStatement.summary.pendingTransactionCosts, 50);
assert.equal(mixedStatement.summary.currentOutstandingObligations, 9350);

const febMixed = app.memberContributionStatement("mixed", { year: "2026", month: "02" }, "2026-03-31");
assert.equal(febMixed.filteredRegister.length, 1);
assert.equal(febMixed.filterTotals.amount, 200);
assert.equal(febMixed.filterTotals.transactions, 1);
assert.equal(febMixed.filteredRegister[0].status, "Partial");

const yearMixed = app.memberContributionStatement("mixed", { year: "2026" }, "2026-03-31");
assert.equal(yearMixed.filteredRegister.length, 3);
assert.equal(yearMixed.filterTotals.amount, 1700);

setState({
  members: [
    { id: "case1", name: "Registered March Start", joined: "2026-02-08", registered: true, registrationMonth: "2026-02", contributionStartMonth: "2026-03", welfareMember: true, merryMember: true, active: true },
    { id: "case2", name: "Registered February Start", joined: "2026-02-08", registered: true, registrationMonth: "2026-02", contributionStartMonth: "2026-02", welfareMember: true, merryMember: true, active: true },
    { id: "case3", name: "Unregistered August Start", joined: "2026-02-08", registered: false, contributionStartMonth: "2026-08", welfareMember: true, merryMember: true, active: true },
    { id: "case4", name: "Unregistered March Start", joined: "2026-02-08", registered: false, contributionStartMonth: "2026-03", welfareMember: true, merryMember: true, active: true }
  ],
  welfare: [
    { id: "c1-mar", memberId: "case1", type: "monthly", amount: 500, date: "2026-03-05", note: "CASE1-MAR" },
    { id: "c1-may", memberId: "case1", type: "monthly", amount: 500, date: "2026-05-05", note: "CASE1-MAY" },
    { id: "c2-feb", memberId: "case2", type: "monthly", amount: 200, date: "2026-02-05", note: "CASE2-FEB" },
    { id: "c2-mar", memberId: "case2", type: "monthly", amount: 500, date: "2026-03-05", note: "CASE2-MAR" },
    { id: "c3-aug", memberId: "case3", type: "monthly", amount: 500, date: "2026-08-05", note: "CASE3-AUG" },
    { id: "c4-mar", memberId: "case4", type: "monthly", amount: 200, date: "2026-03-05", note: "CASE4-MAR" },
    { id: "c4-may", memberId: "case4", type: "monthly", amount: 500, date: "2026-05-05", note: "CASE4-MAY" }
  ],
  loans: [{ id: "case1-loan", memberId: "case1", issued: "2026-04-01", due: "2026-05-01", principal: 1000, transactionCost: 13 }],
  loanPayments: [{ id: "case1-pay", loanId: "case1-loan", principalPaid: 100, interestPaid: 20, date: "2026-04-15" }],
  merryContributions: [{ id: "mc-case1", memberId: "case1", amount: 2000, month: "2026-04", required: true }],
  transactionCosts: [{ id: "case1-cost", memberId: "case1", amount: 13, date: "2026-04-01", category: "Loan M-Pesa send cost", sourceLoanId: "case1-loan" }]
});

assert.equal(app.contributionStatusForMonth("case1", "2026-02", "2026-05-31").status, "Not Applicable");
assert.equal(app.contributionStatusForMonth("case1", "2026-03", "2026-05-31").status, "Paid");
assert.equal(app.contributionStatusForMonth("case1", "2026-04", "2026-05-31").status, "Missed");
assert.equal(app.contributionStatusForMonth("case1", "2026-05", "2026-05-31").status, "Paid");
const case1 = app.memberContributionStatement("case1", {}, "2026-05-31");
assert.equal(case1.summary.registered, true);
assert.equal(case1.summary.registrationMonth, "2026-02");
assert.equal(case1.summary.contributionStartMonth, "2026-03");
assert.equal(case1.summary.missedMonths, 1);
assert.equal(case1.summary.totalLoansReceived, 1000);
assert.equal(case1.summary.totalPrincipalRepaid, 100);
assert.equal(case1.summary.totalInterestPaid, 20);

assert.equal(app.contributionStatusForMonth("case2", "2026-01", "2026-03-31").status, "Not Applicable");
assert.equal(app.contributionStatusForMonth("case2", "2026-02", "2026-03-31").status, "Partial");
assert.equal(app.contributionStatusForMonth("case2", "2026-03", "2026-03-31").status, "Paid");
const case2 = app.memberContributionStatement("case2", {}, "2026-03-31");
assert.equal(case2.summary.registered, true);
assert.equal(case2.summary.partialMonths, 1);
assert.equal(case2.summary.missedMonths, 0);

assert.equal(app.contributionStatusForMonth("case3", "2026-07", "2026-08-31").status, "Not Applicable");
assert.equal(app.contributionStatusForMonth("case3", "2026-08", "2026-08-31").status, "Paid");
const case3 = app.memberContributionStatement("case3", {}, "2026-08-31");
assert.equal(case3.summary.registered, false);
assert.equal(case3.summary.registrationMonth, "");
assert.equal(case3.summary.missedMonths, 0);

assert.equal(app.contributionStatusForMonth("case4", "2026-02", "2026-05-31").status, "Not Applicable");
assert.equal(app.contributionStatusForMonth("case4", "2026-03", "2026-05-31").status, "Partial");
assert.equal(app.contributionStatusForMonth("case4", "2026-04", "2026-05-31").status, "Missed");
assert.equal(app.contributionStatusForMonth("case4", "2026-05", "2026-05-31").status, "Paid");
const case4 = app.memberContributionStatement("case4", {}, "2026-05-31");
assert.equal(case4.summary.registered, false);
assert.equal(case4.summary.partialMonths, 1);
assert.equal(case4.summary.missedMonths, 1);

assert.equal(app.contributionStatusForMonth("case1", "2026-08", "2026-05-31").status, "No record", "Future months should not become missed");

const beforeTransactions = JSON.stringify({
  welfare: app.getState().welfare,
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments,
  merryContributions: app.getState().merryContributions,
  transactionCosts: app.getState().transactionCosts
});
app.getState().members.find((member) => member.id === "case1").contributionStartMonth = "2026-04";
assert.equal(app.contributionStatusForMonth("case1", "2026-03", "2026-05-31").status, "Not Applicable");
assert.equal(app.contributionStatusForMonth("case1", "2026-04", "2026-05-31").status, "Missed");
assert.equal(JSON.stringify({
  welfare: app.getState().welfare,
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments,
  merryContributions: app.getState().merryContributions,
  transactionCosts: app.getState().transactionCosts
}), beforeTransactions, "Changing contributionStartMonth must not alter financial transactions");

setState({
  members: [{ id: "legacy", name: "Legacy Member", joined: "2026-02-08", registered: true, welfareMember: true, merryMember: true, active: true }],
  welfare: [{ id: "legacy-wel", memberId: "legacy", type: "monthly", amount: 500, date: "2026-04-05" }],
  loans: [{ id: "legacy-loan", memberId: "legacy", issued: "2026-05-01", due: "2026-06-01", principal: 3000, transactionCost: 53 }],
  loanPayments: [{ id: "legacy-pay", loanId: "legacy-loan", principalPaid: 300, interestPaid: 100, date: "2026-05-15" }],
  merryContributions: [{ id: "legacy-merry", memberId: "legacy", amount: 2000, month: "2026-05", required: true }],
  transactionCosts: [{ id: "legacy-cost", memberId: "legacy", amount: 53, date: "2026-05-01", category: "Loan M-Pesa send cost", sourceLoanId: "legacy-loan" }]
});
const legacyState = app.getState();
assert.equal(legacyState.members[0].registrationMonth, "2026-02");
assert.equal(legacyState.members[0].contributionStartMonth, "2026-04");
assert.deepEqual(legacyState.welfare, [{ id: "legacy-wel", memberId: "legacy", type: "monthly", amount: 500, date: "2026-04-05" }]);
assert.equal(legacyState.loans.length, 1);
assert.equal(legacyState.loanPayments.length, 1);
assert.equal(legacyState.merryContributions.length, 1);
assert.equal(legacyState.transactionCosts.length, 1);

function scorePart(score, label) {
  return score.breakdown.find((item) => item.label === label).score;
}

setState({
  members: [
    { id: "excellent", name: "Excellent Member", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true },
    { id: "poor", name: "Poor Member", joined: "2026-01-01", registered: false, contributionStartMonth: "2026-03", welfareMember: true, merryMember: true, active: true },
    { id: "other", name: "Other Member", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true }
  ],
  welfare: [
    { id: "fund-1", memberId: "other", type: "other", amount: 200000, date: "2026-01-01", note: "Opening funds" },
    { id: "excellent-registration", memberId: "excellent", type: "registration", amount: 1000, date: "2026-01-01" },
    { id: "excellent-jan", memberId: "excellent", type: "monthly", amount: 500, date: "2026-01-05" },
    { id: "excellent-feb", memberId: "excellent", type: "monthly", amount: 500, date: "2026-02-05" },
    { id: "excellent-mar", memberId: "excellent", type: "monthly", amount: 500, date: "2026-03-05" },
    { id: "excellent-apr", memberId: "excellent", type: "monthly", amount: 500, date: "2026-04-05" },
    { id: "excellent-may", memberId: "excellent", type: "monthly", amount: 500, date: "2026-05-05" },
    { id: "excellent-jun", memberId: "excellent", type: "monthly", amount: 500, date: "2026-06-05" },
    { id: "poor-mar", memberId: "poor", type: "monthly", amount: 200, date: "2026-03-08" }
  ],
  loans: [
    { id: "legacy-standard", memberId: "excellent", issued: "2026-01-10", due: "2026-02-10", principal: 10000, transactionCost: 90 },
    { id: "interest-free", memberId: "poor", type: "interestFree", interestRate: 0, issued: "2026-04-01", due: "2026-05-01", principal: 8000, transactionCost: 78, purpose: "Emergency food", approvalInfo: "Chair approved" },
    { id: "emergency", memberId: "excellent", type: "emergency", interestRate: 0.2, issued: "2026-03-01", due: "2026-04-01", principal: 5000, transactionCost: 57 },
    { id: "custom", memberId: "excellent", type: "custom", interestRate: 0.1, issued: "2026-05-01", due: "2026-06-01", principal: 4000, transactionCost: 53 },
    { id: "overdue", memberId: "poor", type: "standard", interestRate: 0.2, issued: "2026-03-01", due: "2026-03-20", principal: 3000, transactionCost: 53 }
  ],
  loanPayments: [
    { id: "legacy-pay", loanId: "legacy-standard", principalPaid: 10000, interestPaid: 2000, date: "2026-02-05" },
    { id: "emergency-pay", loanId: "emergency", principalPaid: 5000, interestPaid: 1000, date: "2026-03-25" },
    { id: "custom-pay", loanId: "custom", principalPaid: 4000, interestPaid: 400, date: "2026-05-20" },
    { id: "free-partial-pay", loanId: "interest-free", principalPaid: 3000, interestPaid: 0, date: "2026-04-20" }
  ],
  transactionCosts: [
    { id: "loan-cost-legacy-standard", memberId: "excellent", amount: 90, date: "2026-01-10", category: "Loan M-Pesa send cost", sourceLoanId: "legacy-standard" },
    { id: "loan-cost-interest-free", memberId: "poor", amount: 78, date: "2026-04-01", category: "Loan M-Pesa send cost", sourceLoanId: "interest-free" },
    { id: "loan-cost-emergency", memberId: "excellent", amount: 57, date: "2026-03-01", category: "Loan M-Pesa send cost", sourceLoanId: "emergency" },
    { id: "loan-cost-custom", memberId: "excellent", amount: 53, date: "2026-05-01", category: "Loan M-Pesa send cost", sourceLoanId: "custom" },
    { id: "loan-cost-overdue", memberId: "poor", amount: 53, date: "2026-03-01", category: "Loan M-Pesa send cost", sourceLoanId: "overdue" }
  ],
  settings: {
    reservePercent: 20,
    maxLendingPercent: 70,
    maxMemberExposurePercent: 50,
    maxIndividualLoanAmount: 50000
  }
});

const legacyLoan = app.getState().loans.find((loan) => loan.id === "legacy-standard");
const interestFreeLoan = app.getState().loans.find((loan) => loan.id === "interest-free");
const emergencyLoan = app.getState().loans.find((loan) => loan.id === "emergency");
const customLoan = app.getState().loans.find((loan) => loan.id === "custom");
const overdueLoan = app.getState().loans.find((loan) => loan.id === "overdue");

assert.equal(app.loanInterestRate(legacyLoan), 0.2, "Legacy loans without type/rate stay standard 20%");
assert.equal(app.loanComputed(legacyLoan, "2026-01-31").interest, 2000);
assert.equal(app.loanComputed(interestFreeLoan, "2026-04-30").interest, 0);
assert.equal(app.loanComputed(interestFreeLoan, "2026-04-30").principalPending, 5000);
assert.equal(app.loanComputed(interestFreeLoan, "2026-04-30").totalPending, 5000);
assert.equal(app.loanComputed(emergencyLoan, "2026-03-31").interest, 1000);
assert.equal(app.loanComputed(customLoan, "2026-05-31").interest, 400);
assert.equal(app.loanComputed(customLoan, "2026-05-31").status, "Paid");
assert.equal(app.loanComputed(overdueLoan, "2026-04-30").status, "Overdue");

const excellentScore = app.memberCreditScore("excellent", "2026-06-30");
assert.ok(excellentScore.score >= 85);
assert.equal(excellentScore.classification, "Excellent");
assert.equal(scorePart(excellentScore, "Contribution consistency"), 30);
assert.equal(scorePart(excellentScore, "Repayment history and defaults"), 35);
assert.equal(scorePart(excellentScore, "Previous borrowing and successful repayment"), 20);

const poorScore = app.memberCreditScore("poor", "2026-06-30");
assert.equal(app.contributionStatusForMonth("poor", "2026-02", "2026-06-30").status, "Not Applicable");
assert.equal(app.contributionStatusForMonth("poor", "2026-04", "2026-06-30").status, "Missed");
assert.ok(poorScore.score < 60);
assert.equal(poorScore.classification, "Not eligible pending review");
assert.ok(scorePart(poorScore, "Current repayment capacity and outstanding debt") < 10);

const poorStatement = app.memberContributionStatement("poor", {}, "2026-06-30");
assert.equal(poorStatement.summary.currentLoanBalance, 8600);
assert.equal(poorStatement.summary.totalPrincipalRepaid, 3000);
assert.equal(poorStatement.summary.totalInterestPaid, 0);

const freeExposure = app.groupLendingStatus(0, "poor");
assert.equal(freeExposure.memberOutstanding, 8000, "Interest-free principal still counts toward exposure");
assert.ok(freeExposure.currentExposurePercent > 0);

const recommended = app.recommendedBorrowing("excellent", 10000, "", "2026-06-30");
assert.equal(recommended.requestedAmount, 10000);
assert.equal(recommended.currentOutstanding, 0);
assert.equal(recommended.credit.classification, "Excellent");
assert.equal(recommended.recordedContributions, 3000);
assert.equal(recommended.normalPersonalCeiling, 6000);
assert.equal(recommended.recommendedMaximum, 6000);

const loanFeatureState = app.getState();
loanFeatureState.settings.maxIndividualLoanAmount = 6000;
assert.ok(app.recommendedBorrowing("excellent", 10000, "", "2026-06-30").warnings.some((warning) => warning.includes("additional group cap")));

loanFeatureState.settings.maxLendingPercent = 5;
assert.ok(app.recommendedBorrowing("excellent", 10000, "", "2026-06-30").warnings.some((warning) => warning.includes("Group lending capacity")));

loanFeatureState.settings.maxLendingPercent = 70;
loanFeatureState.settings.reservePercent = 95;
assert.ok(app.recommendedBorrowing("excellent", 10000, "", "2026-06-30").warnings.some((warning) => warning.includes("Minimum reserve")));

loanFeatureState.settings.reservePercent = 20;
loanFeatureState.settings.maxIndividualLoanAmount = 50000;
loanFeatureState.settings.maxMemberExposurePercent = 20;
assert.ok(app.recommendedBorrowing("poor", 1000, "", "2026-06-30").warnings.some((warning) => warning.includes("Member exposure")));

const historyBefore = JSON.stringify({
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments,
  welfare: app.getState().welfare,
  transactionCosts: app.getState().transactionCosts
});
app.memberCreditScore("poor", "2026-06-30");
app.recommendedBorrowing("poor", 1000, "", "2026-06-30");
assert.equal(JSON.stringify({
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments,
  welfare: app.getState().welfare,
  transactionCosts: app.getState().transactionCosts
}), historyBefore, "Decision-support calculations must not modify historical records");

const policyMonths = Array.from({ length: 10 }, (_, index) => {
  const month = String(index + 1).padStart(2, "0");
  return { id: `policy-month-${month}`, memberId: "policy-good", type: "monthly", amount: 500, date: `2026-${month}-05` };
});
const defaultPolicyMonths = policyMonths.map((entry) => ({ ...entry, id: `default-${entry.id}`, memberId: "policy-default" }));
const nextLoanPolicyMonths = policyMonths.map((entry) => ({ ...entry, id: `next-${entry.id}`, memberId: "policy-next-loan" }));
setState({
  members: [
    { id: "policy-good", name: "Policy Good", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true },
    { id: "policy-default", name: "Policy Default", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true },
    { id: "policy-next-loan", name: "Policy Next Loan", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true }
  ],
  welfare: [
    { id: "policy-good-registration", memberId: "policy-good", type: "registration", amount: 1000, date: "2026-01-01" },
    { id: "policy-default-registration", memberId: "policy-default", type: "registration", amount: 1000, date: "2026-01-01" },
    { id: "policy-next-registration", memberId: "policy-next-loan", type: "registration", amount: 1000, date: "2026-01-01" },
    ...policyMonths,
    ...defaultPolicyMonths,
    ...nextLoanPolicyMonths
  ],
  loans: [
    { id: "policy-on-time", memberId: "policy-good", issued: "2026-04-01", due: "2026-05-01", principal: 3000 },
    { id: "policy-defaulted", memberId: "policy-default", issued: "2026-01-01", due: "2026-02-01", principal: 1000 },
    { id: "policy-late-with-next", memberId: "policy-next-loan", issued: "2026-01-01", due: "2026-02-01", principal: 1000 },
    { id: "policy-next", memberId: "policy-next-loan", issued: "2026-03-01", due: "2026-04-01", principal: 1000 }
  ],
  loanPayments: [
    { id: "policy-on-time-pay", loanId: "policy-on-time", principalPaid: 3000, interestPaid: 600, date: "2026-05-05" },
    { id: "policy-default-pay", loanId: "policy-defaulted", principalPaid: 1000, interestPaid: 200, date: "2026-02-20" },
    { id: "policy-late-next-pay", loanId: "policy-late-with-next", principalPaid: 1000, interestPaid: 200, date: "2026-02-20" },
    { id: "policy-next-pay", loanId: "policy-next", principalPaid: 1000, interestPaid: 200, date: "2026-03-20" }
  ],
  settings: { reservePercent: 0, maxLendingPercent: 100, maxMemberExposurePercent: 100, maxIndividualLoanAmount: 50000 }
});

assert.equal(app.recordedMonthlyContributions("policy-good", "2026-10-31"), 5000, "Only recorded monthly welfare contributions build the personal ceiling");
assert.equal(app.memberLoanEligibility("policy-good", "2026-10-31").eligible, true, "Registration payment and three paid months qualify the member");
assert.equal(app.loanDefaultStatus(app.getState().loans.find((loan) => loan.id === "policy-on-time"), "2026-05-10").defaulted, false, "Payment inside the ten-day grace period is not a default");
assert.equal(app.loanDefaultStatus(app.getState().loans.find((loan) => loan.id === "policy-defaulted"), "2026-10-31").defaulted, true, "Payment after the grace period is recorded as a default");
assert.equal(app.memberDefaultReduction("policy-default", "2026-10-31").multiplier, 0.5, "Only a member with an unserved default receives the 50% next-loan reduction");
assert.equal(app.memberDefaultReduction("policy-next-loan", "2026-10-31").multiplier, 1, "A later loan consumes the one-time default reduction");

const goodPolicyDecision = app.recommendedBorrowing("policy-good", 10000, "", "2026-10-31");
assert.equal(goodPolicyDecision.normalPersonalCeiling, 10000);
assert.equal(goodPolicyDecision.scoreBand.share, 1);
assert.equal(goodPolicyDecision.recommendedMaximum, 10000);
const defaultPolicyDecision = app.recommendedBorrowing("policy-default", 2500, "", "2026-10-31");
assert.equal(defaultPolicyDecision.defaultAdjustedCeiling, 5000, "The 50% reduction is applied to the personal ceiling after default");
assert.equal(defaultPolicyDecision.scoreBand.share, 0.5, "A 50-69 score receives 50% of the adjusted personal ceiling");
assert.equal(defaultPolicyDecision.recommendedMaximum, 2500);
assert.ok(defaultPolicyDecision.warnings.some((warning) => warning.includes("50%")));
const policyFinancialRecords = JSON.stringify({
  welfare: app.getState().welfare,
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments
});
app.recommendedBorrowing("policy-default", 2500, "", "2026-10-31");
assert.equal(JSON.stringify({
  welfare: app.getState().welfare,
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments
}), policyFinancialRecords, "Constitution policy calculations must not alter historical records");

const constitutionPdf = app.buildConstitutionPdf("CONSTITUTION\nClause 1");
const constitutionDocx = app.buildConstitutionDocx("CONSTITUTION\nClause 1");
assert.equal(Buffer.from(constitutionPdf).subarray(0, 5).toString(), "%PDF-", "Constitution PDF generator returns a PDF");
assert.equal(Buffer.from(constitutionDocx).subarray(0, 2).toString(), "PK", "Constitution Word generator returns a DOCX package");

setState({
  members: [
    { id: "kpi-a", name: "KPI A", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-03", welfareMember: true, merryMember: true, active: true },
    { id: "kpi-b", name: "KPI B", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-03", welfareMember: true, merryMember: true, active: true },
    { id: "kpi-c", name: "KPI C", joined: "2026-01-01", registered: false, contributionStartMonth: "2026-08", welfareMember: true, merryMember: true, active: true }
  ],
  welfare: [
    { id: "kpi-fund", memberId: "kpi-a", type: "other", amount: 50000, date: "2026-01-01" },
    { id: "kpi-a-mar", memberId: "kpi-a", type: "monthly", amount: 500, date: "2026-03-05" },
    { id: "kpi-b-mar", memberId: "kpi-b", type: "monthly", amount: 500, date: "2026-03-06" },
    { id: "kpi-a-apr", memberId: "kpi-a", type: "monthly", amount: 500, date: "2026-04-05" },
    { id: "kpi-b-apr", memberId: "kpi-b", type: "monthly", amount: 500, date: "2026-04-06" },
    { id: "kpi-a-may", memberId: "kpi-a", type: "monthly", amount: 500, date: "2026-05-05" },
    { id: "kpi-a-jun", memberId: "kpi-a", type: "monthly", amount: 500, date: "2026-06-05" },
    { id: "kpi-b-jun", memberId: "kpi-b", type: "monthly", amount: 250, date: "2026-06-06" },
    { id: "kpi-a-jul", memberId: "kpi-a", type: "monthly", amount: 500, date: "2026-07-05" },
    { id: "kpi-b-jul", memberId: "kpi-b", type: "monthly", amount: 500, date: "2026-07-06" },
    { id: "kpi-a-aug", memberId: "kpi-a", type: "monthly", amount: 500, date: "2026-08-05" },
    { id: "kpi-c-aug", memberId: "kpi-c", type: "monthly", amount: 500, date: "2026-08-06" }
  ],
  loans: [
    { id: "kpi-loan-1", memberId: "kpi-a", type: "standard", interestRate: 0.2, principal: 10000, transactionCost: 90, issued: "2026-04-01", due: "2026-05-01" },
    { id: "kpi-loan-2", memberId: "kpi-b", type: "interestFree", interestRate: 0, principal: 8000, transactionCost: 78, issued: "2026-07-01", due: "2026-08-05" },
    { id: "kpi-loan-3", memberId: "kpi-b", type: "standard", interestRate: 0.2, principal: 5000, transactionCost: 57, issued: "2026-05-01", due: "2026-06-01" }
  ],
  loanPayments: [
    { id: "kpi-pay-1", loanId: "kpi-loan-1", principalPaid: 5000, interestPaid: 1000, date: "2026-04-20" },
    { id: "kpi-pay-2", loanId: "kpi-loan-2", principalPaid: 1000, interestPaid: 0, date: "2026-08-10" }
  ],
  transactionCosts: [
    { id: "kpi-cost-1", memberId: "kpi-a", amount: 90, date: "2026-04-01", category: "Loan M-Pesa send cost", sourceLoanId: "kpi-loan-1" },
    { id: "kpi-cost-2", memberId: "kpi-b", amount: 78, date: "2026-07-01", category: "Loan M-Pesa send cost", sourceLoanId: "kpi-loan-2" },
    { id: "kpi-cost-3", memberId: "kpi-b", amount: 57, date: "2026-05-01", category: "Loan M-Pesa send cost", sourceLoanId: "kpi-loan-3" }
  ],
  settings: {
    reservePercent: 45,
    maxLendingPercent: 30,
    maxMemberExposurePercent: 50,
    maxIndividualLoanAmount: 20000
  }
});

assert.equal(app.kpiPeriodMonths("6", "2026-08").join(","), "2026-03,2026-04,2026-05,2026-06,2026-07,2026-08");
assert.equal(app.kpiPeriodMonths("12", "2026-08").length, 12);
assert.equal(app.kpiPeriodMonths("all", "2026-08").join(","), "2026-01,2026-02,2026-03,2026-04,2026-05,2026-06,2026-07,2026-08");

const mayMovement = app.monthFinancialMovement("2026-05");
assert.equal(mayMovement.contributions, 500);
assert.equal(mayMovement.loansIssued, 5000);
assert.equal(mayMovement.loanRepayments, 0);
assert.equal(mayMovement.moneyOut, 5000, "Transaction costs are administrative, not welfare cash out");
assert.equal(mayMovement.transactionCosts, 57);

const augustKpis = app.financialKpis("6", "2026-08");
assert.equal(augustKpis.cards.activeMembers, 3);
assert.equal(augustKpis.cards.totalContributions, 5250);
assert.equal(augustKpis.cards.interestEarned, 1000);
assert.equal(augustKpis.cards.loanRepayments, 7000);
assert.equal(augustKpis.cards.expenses, 0);
assert.equal(augustKpis.cards.transactionCosts, 225);
assert.equal(augustKpis.cards.outstandingLoans, 17000);
assert.equal(augustKpis.cards.overdueLoans, 3);
assert.equal(augustKpis.cashPosition.outstandingLoans, 17000);
assert.equal(augustKpis.rows.at(-1).month, "2026-08");
assert.equal(augustKpis.rows.at(-1).loansIssued, 0);
assert.equal(augustKpis.rows.at(-1).loanRepayments, 1000);
assert.equal(augustKpis.comparisons.contributions.value, 0);
assert.equal(app.financialKpis("6", "2026-03").comparisons.contributions.label, "No previous-month data");

app.getState().settings.reservePercent = 70;
const kpiAlerts = app.financialAlerts("2026-08");
const julyKpiAlerts = app.financialAlerts("2026-07");
assert.ok(kpiAlerts.some((alert) => alert.message.includes("missed August")), "Missed contributions alert should use contribution start rules");
assert.ok(kpiAlerts.some((alert) => alert.message.includes("overdue")), "Overdue loan alert expected");
assert.ok(julyKpiAlerts.some((alert) => alert.message.includes("approaching due date")), "Approaching due-date alert expected");
assert.ok(kpiAlerts.some((alert) => alert.message.includes("Group loan exposure")), "Group exposure alert expected");
assert.ok(kpiAlerts.some((alert) => alert.message.toLowerCase().includes("reserve")), "Reserve alert expected");
assert.equal(app.contributionStatusForMonth("kpi-c", "2026-07", "2026-08-31").status, "Not Applicable");
assert.equal(app.loanComputed(app.getState().loans.find((loan) => loan.id === "kpi-loan-2"), "2026-08-31").interest, 0);
assert.equal(app.groupLendingStatus(0, "kpi-b").memberOutstanding, 12000);

const augustRegister = app.allMemberContributionRegister("2026", "08", "2026-08-31");
assert.equal(augustRegister.rows.length, 3);
assert.equal(augustRegister.totals.expected, 1500);
assert.equal(augustRegister.totals.paid, 1000);
assert.equal(augustRegister.totals.deficit, 500);
assert.equal(augustRegister.totals.paidMembers, 2);
assert.equal(augustRegister.totals.missedMembers, 1);
assert.equal(augustRegister.rows.find((row) => row.memberId === "kpi-b").status, "Missed");
assert.equal(augustRegister.rows.find((row) => row.memberId === "kpi-c").registration, "Not Registered");

const julyRegister = app.allMemberContributionRegister("2026", "07", "2026-07-31");
assert.equal(julyRegister.rows.find((row) => row.memberId === "kpi-c").status, "Not Applicable");
assert.equal(julyRegister.totals.expected, 1000);

const allMonthRegister = app.allMemberContributionRegister("2026", "", "2026-08-31");
assert.equal(allMonthRegister.months.join(","), "2026-01,2026-02,2026-03,2026-04,2026-05,2026-06,2026-07,2026-08");
assert.equal(allMonthRegister.rows.find((row) => row.memberId === "kpi-c").expected, 500);
assert.equal(allMonthRegister.rows.find((row) => row.memberId === "kpi-c").status, "Paid");
assert.equal(allMonthRegister.rows.find((row) => row.memberId === "kpi-b").status, "Missed");

const contributionMatrix = app.allMemberContributionMonthMatrix("2026", "2026-08-31");
assert.equal(contributionMatrix.months.join(","), "2026-01,2026-02,2026-03,2026-04,2026-05,2026-06,2026-07,2026-08");
assert.equal(contributionMatrix.rows.find((row) => row.memberId === "kpi-c").months[6].status, "Not Applicable");
assert.equal(contributionMatrix.rows.find((row) => row.memberId === "kpi-c").months[7].status, "Paid");

setState({
  members: [
    { id: "alpha", name: "Alpha Member", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true },
    { id: "beta", name: "Beta Member", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true },
    { id: "gamma", name: "Gamma Member", joined: "2026-01-01", registered: true, registrationMonth: "2026-01", contributionStartMonth: "2026-01", welfareMember: true, merryMember: true, active: true }
  ],
  welfare: [
    { id: "opening", memberId: "alpha", type: "other", amount: 71940, date: "2026-08-31" },
    { id: "september-contribution", memberId: "alpha", type: "monthly", amount: 4500, date: "2026-09-05" }
  ],
  loans: [{ id: "settle-loan", memberId: "alpha", type: "standard", interestRate: 0.2, principal: 31500, transactionCost: 78, issued: "2026-09-10", due: "2026-10-10" }],
  transactionCosts: [{ id: "loan-cost-settle-loan", memberId: "alpha", amount: 78, date: "2026-09-10", category: "Loan M-Pesa send cost", sourceLoanId: "settle-loan" }],
  merryPayouts: [{ id: "alpha-payout", memberId: "alpha", amount: 14000, month: "2026-08", order: 1 }],
  settings: {
    reservePercent: 25,
    maxLendingPercent: 70,
    maxMemberExposurePercent: 50,
    maxIndividualLoanAmount: 50000,
    merryOrder: ["Alpha", "Beta", "Gamma"],
    merryCycleStartMonth: "2026-08"
  }
});

const settlementLimits = app.loanPaymentLimits("settle-loan", "", "2026-09-15");
assert.equal(settlementLimits.principalRemaining, 31500);
assert.equal(settlementLimits.interestRemaining, 6300);
assert.equal(settlementLimits.totalRemaining, 37800);

const principalFirstPartial = app.allocateLoanPayment("settle-loan", 12000, "principal-first", "", "2026-09-15");
assert.equal(principalFirstPartial.principalPaid, 12000, "Partial payment can be allocated to principal first");
assert.equal(principalFirstPartial.interestPaid, 0);
assert.equal(principalFirstPartial.unallocated, 0);

const interestFirstPartial = app.allocateLoanPayment("settle-loan", 12000, "interest-first", "", "2026-09-15");
assert.equal(interestFirstPartial.interestPaid, 6300, "Partial payment can be allocated to interest first");
assert.equal(interestFirstPartial.principalPaid, 5700);

const fullSettlement = app.allocateLoanPayment("settle-loan", 37800, "principal-first", "", "2026-09-15");
assert.equal(fullSettlement.principalPaid, 31500, "Settle full balance uses the remaining principal exactly");
assert.equal(fullSettlement.interestPaid, 6300, "Settle full balance uses the remaining interest exactly");
assert.equal(fullSettlement.unallocated, 0);

const reconciliationBeforePayment = app.financialReconciliation("2026-09");
assert.equal(reconciliationBeforePayment.openingPosition, 71940);
assert.equal(reconciliationBeforePayment.contributions, 4500);
assert.equal(reconciliationBeforePayment.interestCharged, 6300);
assert.equal(reconciliationBeforePayment.expectedClosing, 82740);
assert.equal(reconciliationBeforePayment.actualClosing, 82740);
assert.equal(reconciliationBeforePayment.difference, 0, "Closing estimated position reconciles without double-counting loan principal");

const nextSlot = app.nextMerryPayoutSlot();
assert.equal(nextSlot.order, 2, "The next unpaid member follows the configured payout order");
assert.equal(nextSlot.member.id, "beta");
assert.deepEqual(app.merryPayoutBatchPlan([2, 3]).map((slot) => slot.member.id), ["beta", "gamma"], "A batch keeps each selected payout member separate");

const costsBeforeLoanSettlement = JSON.stringify(app.getState().transactionCosts);
app.getState().loanPayments.push({ id: "full-settlement", loanId: "settle-loan", principalPaid: 31500, interestPaid: 6300, date: "2026-09-15" });
const settledCost = app.transactionCostComputed(app.getState().transactionCosts[0], "2026-09-30");
assert.equal(settledCost.status, "Cleared with loan", "A linked transaction cost clears administratively only after the loan is fully settled");
assert.equal(settledCost.pending, 0);
assert.equal(JSON.stringify(app.getState().transactionCosts), costsBeforeLoanSettlement, "Automatic cost clearing does not create or change financial transactions");

app.getState().loanPayments[0].principalPaid = 30000;
const reopenedCost = app.transactionCostComputed(app.getState().transactionCosts[0], "2026-09-30");
assert.equal(reopenedCost.status, "Pending", "Editing a full repayment back to partial reopens the administrative cost status");
app.getState().loanPayments[0].principalPaid = 31500;
app.getState().loanPayments[0].interestPaid = 7300;
assert.ok(app.financialDataQualityWarnings("2026-09-30").some((warning) => warning.includes("interest payment above")), "Reconciliation warns when interest is entered above the remaining contract interest");

setState({
  members: [
    {
      id: "exiting",
      name: "Exiting Member",
      joined: "2026-02-01",
      registered: true,
      registrationMonth: "2026-02",
      contributionStartMonth: "2026-03",
      welfareMember: true,
      merryMember: true,
      active: false,
      membershipStatus: "exited",
      exit: { effectiveMonth: "2026-07", finalContributionMonth: "2026-06", reason: "Voluntary exit" }
    },
    { id: "next-member", name: "Next Member", joined: "2026-02-01", registered: true, registrationMonth: "2026-02", contributionStartMonth: "2026-03", welfareMember: true, merryMember: true, active: true }
  ],
  welfare: [
    { id: "exit-reg", memberId: "exiting", type: "registration", amount: 1000, date: "2026-02-02" },
    { id: "exit-mar", memberId: "exiting", type: "monthly", amount: 500, date: "2026-03-05" },
    { id: "exit-apr", memberId: "exiting", type: "monthly", amount: 500, date: "2026-04-05" },
    { id: "exit-may", memberId: "exiting", type: "monthly", amount: 500, date: "2026-05-05" }
  ],
  loans: [{ id: "exit-loan", memberId: "exiting", issued: "2026-04-01", due: "2026-05-01", principal: 1000, transactionCost: 13 }],
  loanPayments: [{ id: "exit-loan-pay", loanId: "exit-loan", principalPaid: 200, interestPaid: 0, date: "2026-04-20" }],
  transactionCosts: [{ id: "exit-cost", memberId: "exiting", amount: 13, date: "2026-04-01", category: "Loan M-Pesa send cost", sourceLoanId: "exit-loan" }],
  merryContributions: [{ id: "next-gave", memberId: "next-member", amount: 2000, month: "2026-03", required: true }],
  merryPayouts: [
    { id: "exit-payout", memberId: "exiting", amount: 2000, month: "2026-03", order: 1 },
    { id: "next-payout", memberId: "next-member", amount: 2000, month: "2026-04", order: 2 }
  ]
});

assert.equal(app.membershipStatus(app.getState().members[0]), "Exited");
assert.equal(app.contributionStatusForMonth("exiting", "2026-02", "2026-08-31").status, "Not Applicable", "Months before contribution start remain not applicable after exit");
assert.equal(app.contributionStatusForMonth("exiting", "2026-06", "2026-08-31").status, "Missed", "The last required month before exit is still assessed");
assert.equal(app.contributionStatusForMonth("exiting", "2026-07", "2026-08-31").status, "Not Applicable", "The effective exit month is not missed");
assert.equal(app.contributionStatusForMonth("exiting", "2026-08", "2026-08-31").status, "Not Applicable", "Future months after exit are never missed");
assert.equal(app.contributionRequiredMonths(app.getState().members[0], "2026-08-31").join(","), "2026-03,2026-04,2026-05,2026-06");

const exitStatement = app.memberContributionStatement("exiting", {}, "2026-08-31");
assert.equal(exitStatement.summary.requiredMonths, 4, "The statement stops required months before the effective exit month");
assert.equal(exitStatement.summary.missedMonths, 1, "Only June remains missed before exit");
assert.equal(exitStatement.summary.membershipStatus, "Exited");
assert.equal(exitStatement.summary.exit.effectiveMonth, "2026-07");

const exitSettlement = app.memberExitSettlement("exiting", "2026-08-31", "2026-07");
assert.equal(exitSettlement.contributionDeficit, 500);
assert.equal(exitSettlement.loanBalance, 1000, "Exit settlement uses the existing principal and interest calculation");
assert.equal(exitSettlement.monthlyContributions, 1500, "Only monthly welfare contributions are considered for a possible return");
assert.equal(exitSettlement.contributionReturnEligible, 0, "No-refund policy keeps monthly contributions in the Group");
assert.equal(exitSettlement.interestReturnAmount, 0, "Loan interest is never included in an exit return");
assert.equal(exitSettlement.totalOutstanding, 1000, "Merry-go and transaction costs are outside the welfare-only exit settlement");
assert.equal(app.memberExitSettlement("exiting", "2026-08-31", "2026-06").contributionDeficit, 0, "A proposed earlier exit month recalculates the settlement without changing the member");
assert.equal(app.exitPolicyDetails().label, "No refund of welfare contributions");

const contributionReturn = app.memberExitSettlement("exiting", "2026-08-31", "2026-07", {
  finalContributionMonth: "2026-06",
  policy: "contributions-only",
  contributionReturnAmount: 1500
});
assert.equal(contributionReturn.contributionReturnEligible, 1500);
assert.equal(contributionReturn.cashPayout, 1500, "The contributions-only option returns only recorded monthly welfare contributions");
assert.equal(contributionReturn.loanSetoff, 0);
assert.equal(contributionReturn.recoverableLoanBalance, 1000, "A contributions-only return does not silently clear a loan");

const contributionSetoff = app.memberExitSettlement("exiting", "2026-08-31", "2026-07", {
  finalContributionMonth: "2026-06",
  policy: "contributions-after-debt",
  contributionReturnAmount: 1500
});
assert.equal(contributionSetoff.loanSetoff, 1000, "The contribution-first policy applies the approved amount to debt before cash");
assert.equal(contributionSetoff.cashPayout, 500);
assert.equal(contributionSetoff.recoverableLoanBalance, 0);

const individualInterestBenefit = app.memberExitSettlement("exiting", "2026-08-31", "2026-07", {
  finalContributionMonth: "2026-06",
  policy: "contributions-after-debt",
  contributionReturnAmount: 1500,
  interestSharePolicy: "individual-interest-divided",
  interestShareDivisor: 12
});
assert.equal(individualInterestBenefit.individualInterestPaid, 0, "Only interest actually paid by this member is considered for their individual interest benefit");
assert.equal(individualInterestBenefit.interestShareDivisor, 12);
assert.equal(individualInterestBenefit.interestReturnAmount, 0, "A member with no recorded interest payment receives no individual-interest benefit");

app.getState().loanPayments[0].interestPaid = 200;
const calculatedInterestBenefit = app.memberExitSettlement("exiting", "2026-08-31", "2026-07", {
  finalContributionMonth: "2026-06",
  policy: "contributions-after-debt",
  contributionReturnAmount: 1500,
  interestSharePolicy: "individual-interest-divided",
  interestShareDivisor: 12
});
assert.equal(calculatedInterestBenefit.individualInterestPaid, 200);
assert.equal(calculatedInterestBenefit.interestReturnAmount, 16.67, "The individual interest benefit is this member's recorded interest divided by the selected welfare-member divisor, rounded to cents");
assert.equal(calculatedInterestBenefit.loanSetoff, 800, "Set-off cannot exceed the actual remaining loan balance after recorded interest repayment");
assert.equal(calculatedInterestBenefit.cashPayout, 716.67);
app.getState().loanPayments[0].interestPaid = 0;

const allWelfareSetoff = app.memberExitSettlement("exiting", "2026-08-31", "2026-07", {
  finalContributionMonth: "2026-06",
  policy: "all-welfare-payments-after-debt",
  contributionReturnAmount: 2500,
  interestSharePolicy: "individual-interest-divided",
  interestShareDivisor: 12
});
assert.equal(allWelfareSetoff.registrationReturnEligible, 1000, "The exceptional all-welfare option can include a recorded registration payment");
assert.equal(allWelfareSetoff.contributionReturnEligible, 2500);
assert.equal(allWelfareSetoff.monthlyContributionReturnAmount, 1500);
assert.equal(allWelfareSetoff.registrationReturnAmount, 1000);
assert.equal(allWelfareSetoff.loanSetoff, 1000, "The all-welfare set-off option recovers loan debt before a cash payment");
assert.equal(allWelfareSetoff.cashPayout, 1500, "Any approved benefit beyond cleared debt is visible as a cash exit payment");

const settlementDateInterest = app.memberExitSettlement("exiting", "2026-08-31", "2026-07", {
  finalContributionMonth: "2026-06",
  policy: "all-welfare-payments-after-debt",
  contributionReturnAmount: 2500,
  interestSharePolicy: "individual-interest-divided",
  interestShareCutoff: "settlement-date",
  interestShareDivisor: 12,
  defaultDisposition: "Defaulted - recovery pursued"
});
assert.equal(settlementDateInterest.interestShareAsOf, "2026-08-31");
assert.equal(settlementDateInterest.groupDeclaredDefault, true, "A documented refusal may be recorded as a group-declared default even before the automatic grace calculation would flag it");
assert.equal(settlementDateInterest.defaultedLoanBalance, 1000);

const refusedDefault = app.memberExitSettlement("exiting", "2026-08-31", "2026-07", {
  finalContributionMonth: "2026-06",
  policy: "no-refund",
  defaultDisposition: "Defaulted - full write-off",
  writeOffAmount: 1000
});
assert.equal(refusedDefault.defaultedLoanCount, 1, "An unpaid loan after the grace period is identified as defaulted");
assert.equal(refusedDefault.defaultedLoanBalance, 1000);
assert.equal(refusedDefault.writeOffAmount, 1000);
assert.equal(refusedDefault.recoverableLoanBalance, 0);
assert.equal(app.finalContributionMonth(app.getState().members[0], "", "2026-08-31"), "2026-06");
assert.equal(app.effectiveExitMonth("2026-06"), "2026-07", "The month after the final contribution begins the exit");
assert.ok(app.standardExitClause("contributions-after-debt", "individual-interest-divided").includes("Member's paid interest divided by welfare members"));
assert.equal(app.exitPolicyUsesDebtSetoff("all-welfare-payments-after-debt"), true);

const positionBeforeExitSettlement = app.welfarePositionAsAt("2026-08-31");
const exitingMember = app.getState().members.find((member) => member.id === "exiting");
const rawLoanBeforeExitSettlement = app.loanComputed(app.getState().loans[0], "2026-08-31").totalPending;
exitingMember.exit = {
  ...exitingMember.exit,
  settlementDate: "2026-08-01",
  loanSetoff: 1000,
  writeOffAmount: 0,
  cashPayout: 500,
  cashPayoutStatus: "not-paid"
};
const setoffOnlyPosition = app.welfarePositionAsAt("2026-08-31");
assert.equal(setoffOnlyPosition.estimatedPosition, positionBeforeExitSettlement.estimatedPosition - 1000, "An approved exit debt set-off reduces the displayed welfare position without altering the original loan");
assert.equal(setoffOnlyPosition.kitCash, positionBeforeExitSettlement.kitCash, "An unpaid exit cash amount does not reduce kit cash");
assert.equal(app.memberContributionStatement("exiting", {}, "2026-08-31").summary.currentLoanBalance, rawLoanBeforeExitSettlement - 1000, "The member statement shows the recoverable balance after the approved set-off");
assert.equal(app.loanComputed(app.getState().loans[0], "2026-08-31").totalPending, rawLoanBeforeExitSettlement, "Exit set-off leaves the original loan transaction and calculation intact");
assert.equal(app.exitSettlementAdjustmentsAsAt("2026-07-31").loanReduction, 0, "A settlement does not affect months before its settlement date");
assert.equal(app.exitSettlementAdjustmentsAsAt("2026-08-31").loanSetoff, 1000, "The dated settlement is included from its settlement date");
assert.equal(app.adjustedLoanBalance("exit-loan", "2026-08-31").totalPending, 0, "A fully settled exit loan has no recoverable balance");
assert.equal(app.loanRecoveryStatus(app.getState().loans[0], "2026-08-31").label, "Recovered", "A full exit set-off is labelled as recovered");
assert.equal(app.loanPaymentLimits("exit-loan", "", "2026-08-31").totalRemaining, 0, "A recovered exit loan cannot be collected a second time");

exitingMember.exit.loanSetoff = 300;
const partialRecovery = app.memberExitRecovery("exiting", "2026-08-31");
assert.equal(partialRecovery.remaining, rawLoanBeforeExitSettlement - 300, "A partial set-off leaves only the correct recoverable balance");
assert.equal(partialRecovery.label, "Partially recovered", "A partly settled exit remains visible for recovery");
exitingMember.exit.loanSetoff = 1000;

exitingMember.exit.cashPayoutStatus = "paid";
const paidExitPosition = app.welfarePositionAsAt("2026-08-31");
assert.equal(paidExitPosition.kitCash, positionBeforeExitSettlement.kitCash - 500, "A confirmed exit cash payment reduces kit cash");
assert.equal(paidExitPosition.estimatedPosition, positionBeforeExitSettlement.estimatedPosition - 1500, "Set-off and confirmed cash payout both reduce the welfare position");
assert.equal(app.financialReconciliation("2026-08").difference, 0, "The financial position check includes dated exit settlements in its expected closing balance");

exitingMember.exit.loanSetoff = 0;
exitingMember.exit.writeOffAmount = rawLoanBeforeExitSettlement;
exitingMember.exit.cashPayout = 0;
const writtenOffPosition = app.welfarePositionAsAt("2026-08-31");
assert.equal(writtenOffPosition.pendingTotal, 0, "An approved full write-off removes the amount from displayed outstanding debt");
assert.equal(writtenOffPosition.estimatedPosition, positionBeforeExitSettlement.estimatedPosition - rawLoanBeforeExitSettlement, "A write-off reduces the displayed welfare position by the approved unrecoverable debt");
assert.equal(app.loanComputed(app.getState().loans[0], "2026-08-31").totalPending, rawLoanBeforeExitSettlement, "A write-off does not rewrite historical loan transactions");
assert.equal(app.loanRecoveryStatus(app.getState().loans[0], "2026-08-31").label, "Fully written off", "A full approved write-off is removed from active recovery with its final outcome retained");

exitingMember.exit.writeOffAmount = 200;
exitingMember.exit.loanSetoff = 300;
const partialWriteOff = app.memberExitRecovery("exiting", "2026-08-31");
assert.equal(partialWriteOff.remaining, rawLoanBeforeExitSettlement - 500, "Partial recovery plus write-off leaves the correct recoverable amount");
assert.equal(partialWriteOff.label, "Partially written off", "A partial write-off remains visible for recovery");

exitingMember.exit.loanSetoff = 0;
exitingMember.exit.writeOffAmount = 0;
exitingMember.exit.defaultDisposition = "Defaulted - recovery pursued";
assert.equal(app.memberExitRecovery("exiting", "2026-08-31").label, "Defaulted", "A documented exit default remains an active recovery outcome");
app.getState().loanPayments.push({ id: "exit-follow-up", loanId: "exit-loan", principalPaid: 500, interestPaid: 0, date: "2026-08-15" });
assert.equal(app.memberExitRecovery("exiting", "2026-08-31").remaining, rawLoanBeforeExitSettlement - 500, "A subsequent repayment by an exited member reduces recoverable debt");
app.getState().loanPayments = app.getState().loanPayments.filter((payment) => payment.id !== "exit-follow-up");
assert.ok(app.exitAuditChanges({ loanSetoff: 0, writeOffAmount: 0 }, { loanSetoff: 300, writeOffAmount: 200 }).includes("loan set-off"), "Changing an exited member settlement is identified for the exit audit history");
exitingMember.exit.loanSetoff = 0;
exitingMember.exit.writeOffAmount = rawLoanBeforeExitSettlement;
exitingMember.exit.defaultDisposition = "Defaulted - full write-off";

const exitFinancialRecords = JSON.stringify({
  welfare: app.getState().welfare,
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments,
  transactionCosts: app.getState().transactionCosts,
  merryContributions: app.getState().merryContributions,
  merryPayouts: app.getState().merryPayouts
});
app.getState().members.find((member) => member.id === "exiting").exit.effectiveMonth = "2026-06";
assert.equal(app.contributionStatusForMonth("exiting", "2026-06", "2026-08-31").status, "Not Applicable", "Changing the exit month updates contribution eligibility");
assert.equal(JSON.stringify({
  welfare: app.getState().welfare,
  loans: app.getState().loans,
  loanPayments: app.getState().loanPayments,
  transactionCosts: app.getState().transactionCosts,
  merryContributions: app.getState().merryContributions,
  merryPayouts: app.getState().merryPayouts
}), exitFinancialRecords, "Recording or changing an exit must not alter financial transactions");

console.log("Calculation tests passed");

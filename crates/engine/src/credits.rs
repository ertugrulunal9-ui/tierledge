use crate::schema::{CreditProfile, CreditProgram, CreditsReport, Dataset, EvaluatedCredit};

fn company_rank(req: &str) -> u8 {
    match req {
        "none" | "not_stated" => 0,
        "any_registered" => 1,
        "us_or_eu" => 2,
        _ => 3,
    }
}

fn funding_rank(req: &str) -> u8 {
    match req {
        "bootstrapped" | "not_stated" => 0,
        "accelerator_or_vc" => 1,
        "vc_funded" => 2,
        _ => 3,
    }
}

pub fn evaluate_one(prog: &CreditProgram, profile: &CreditProfile) -> EvaluatedCredit {
    let user_company = company_rank(&profile.company_status);
    let need_company = company_rank(&prog.company_requirement);
    let user_funding = funding_rank(&profile.funding_stage);
    let need_funding = funding_rank(&prog.funding_requirement);
    let realistic = if user_funding >= 1 {
        prog.realistic_funded_value_usd
    } else {
        prog.realistic_solo_value_usd
    };

    let (eligibility, reason) = if prog.status == "paused" {
        (
            "conditional_or_paused",
            "Program applications are currently paused by the provider.",
        )
    } else if prog.status == "waitlist" {
        (
            "conditional_or_paused",
            "Program cohort is currently waitlisted or capacity-limited.",
        )
    } else if prog.status == "unconfirmed" {
        (
            "conditional_or_paused",
            "The provider has no public page for this program, so we cannot confirm it.",
        )
    } else if prog.student_or_oss_only && !profile.is_student_or_oss {
        (
            "ineligible",
            "Requires student enrollment or qualifying open-source maintainer status.",
        )
    } else if user_company < need_company {
        (
            "ineligible",
            "Requires an incorporated/registered company entity to apply.",
        )
    } else if user_funding < need_funding {
        (
            "ineligible",
            "Requires accelerator, VC partner, or institutional funding referral.",
        )
    } else if user_company == 0 && prog.company_requirement == "not_stated" {
        (
            "eligible",
            "Matches your funding profile. The provider does not say whether you need a registered company.",
        )
    } else {
        ("eligible", "Matches your company and funding profile.")
    };

    let shown_realistic = if eligibility == "eligible" { realistic } else { 0 };
    EvaluatedCredit {
        id: prog.id.clone(),
        name: prog.name.clone(),
        provider: prog.provider.clone(),
        status: prog.status.clone(),
        eligibility: eligibility.into(),
        reason: reason.into(),
        headline_value_usd: prog.headline_value_usd,
        realistic_value_usd: shown_realistic,
        expiry_months: prog.expiry_months,
        official_url: prog.official_url.clone(),
        last_verified: prog.last_verified.clone(),
    }
}

pub fn evaluate_credits(ds: &Dataset, profile: &CreditProfile) -> CreditsReport {
    let items: Vec<EvaluatedCredit> = ds
        .credits
        .iter()
        .filter(|c| profile.category == "all" || c.category == profile.category)
        .map(|c| evaluate_one(c, profile))
        .collect();
    let eligible_count = items.iter().filter(|i| i.eligibility == "eligible").count();
    let headline_total_usd = items.iter().map(|i| i.headline_value_usd).sum();
    let realistic_total_usd = items.iter().map(|i| i.realistic_value_usd).sum();

    CreditsReport {
        items,
        eligible_count,
        headline_total_usd,
        realistic_total_usd,
    }
}

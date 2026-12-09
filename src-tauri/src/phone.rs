//! Phone normalisation (prd.md F4). Applied before every save and before the
//! duplicate check, so `98450 11223` and `+91 98450-11223` are the same number.

// Remove once create_contact and update_contact call normalize_phone.
#![allow(dead_code)]

/// 1. Keep digits only.
/// 2. 10 digits: prefix `91`.
/// 3. 11 digits starting with `0`: drop the `0`, prefix `91`.
/// 4. Otherwise keep as is (international numbers).
pub fn normalize_phone(raw: &str) -> String {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    match digits.len() {
        10 => format!("91{digits}"),
        11 if digits.starts_with('0') => format!("91{}", &digits[1..]),
        _ => digits,
    }
}

#[cfg(test)]
mod tests {
    use super::normalize_phone;

    #[test]
    fn indian_mobiles_get_the_country_code() {
        assert_eq!(normalize_phone("98450 11223"), "919845011223");
        assert_eq!(normalize_phone("+91-98450-11223"), "919845011223");
        assert_eq!(normalize_phone("098450 11223"), "919845011223");
    }

    #[test]
    fn international_and_empty_numbers_are_kept() {
        assert_eq!(normalize_phone("+1 415 555 0100"), "14155550100");
        assert_eq!(normalize_phone(""), "");
    }
}

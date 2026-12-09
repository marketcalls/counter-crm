//! The one error type every command returns.
//!
//! Serialises to `{ code, message, existingId?, existingName? }`, which is the
//! `AppError` type in `src/lib/api.ts`.

use serde::ser::{Serialize, SerializeStruct, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    /// Code `NOT_FOUND`.
    #[error("{0}")]
    NotFound(String),
    /// Code `VALIDATION`. The message is shown to the user as is.
    #[error("{0}")]
    Validation(String),
    /// Code `DUPLICATE_PHONE`: the normalised phone already belongs to a contact.
    #[error("This number belongs to {existing_name}")]
    DuplicatePhone { existing_id: i64, existing_name: String },
    /// Code `DB`.
    #[error("{0}")]
    Db(String),
    /// Code `IO`.
    #[error("{0}")]
    Io(String),
}

pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    pub fn code(&self) -> &'static str {
        match self {
            AppError::NotFound(_) => "NOT_FOUND",
            AppError::Validation(_) => "VALIDATION",
            AppError::DuplicatePhone { .. } => "DUPLICATE_PHONE",
            AppError::Db(_) => "DB",
            AppError::Io(_) => "IO",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            AppError::DuplicatePhone { existing_id, existing_name } => {
                let mut s = serializer.serialize_struct("AppError", 4)?;
                s.serialize_field("code", self.code())?;
                s.serialize_field("message", &self.to_string())?;
                s.serialize_field("existingId", existing_id)?;
                s.serialize_field("existingName", existing_name)?;
                s.end()
            }
            _ => {
                let mut s = serializer.serialize_struct("AppError", 2)?;
                s.serialize_field("code", self.code())?;
                s.serialize_field("message", &self.to_string())?;
                s.end()
            }
        }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        match e {
            rusqlite::Error::QueryReturnedNoRows => AppError::NotFound("Record not found".into()),
            other => AppError::Db(other.to_string()),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e.to_string())
    }
}

impl From<csv::Error> for AppError {
    fn from(e: csv::Error) -> Self {
        AppError::Io(e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::Db(e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duplicate_phone_serialises_with_existing_contact() {
        let e = AppError::DuplicatePhone { existing_id: 7, existing_name: "Ananya Rao".into() };
        let json = serde_json::to_value(&e).unwrap();
        assert_eq!(json["code"], "DUPLICATE_PHONE");
        assert_eq!(json["message"], "This number belongs to Ananya Rao");
        assert_eq!(json["existingId"], 7);
        assert_eq!(json["existingName"], "Ananya Rao");
    }

    #[test]
    fn other_errors_have_code_and_message_only() {
        let json = serde_json::to_value(AppError::Validation("Name is required".into())).unwrap();
        assert_eq!(json, serde_json::json!({ "code": "VALIDATION", "message": "Name is required" }));
    }
}

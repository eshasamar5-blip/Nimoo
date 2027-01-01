pub fn due(q: &mut Vec<(i64, String)>, now: i64) -> Vec<String> {
    let mut ids = vec![];
    q.retain(|(at, id)| {
        if *at > now {
            return true;
        }
        if now - *at < 120 {
            ids.push(id.clone())
        }
        false
    });
    ids
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wake() {
        let mut q = vec![
            (20, "expired".into()),
            (170, "current".into()),
            (210, "next".into()),
        ];
        assert_eq!(due(&mut q, 200), vec!["current"]);
        assert!(due(&mut q, 201).is_empty());
        assert_eq!(q.len(), 1)
    }
}

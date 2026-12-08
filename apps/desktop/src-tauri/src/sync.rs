//! Synchronisation avec un DAW (V1 — squelette) : MIDI Clock, MTC, Ableton Link.

/// Impulsions MIDI Clock par noire.
pub const MIDI_CLOCK_PPQN: u32 = 24;

/// Intervalle entre deux impulsions MIDI Clock pour un tempo donné.
pub fn clock_interval_micros(bpm: f64) -> u64 {
    // Tempo invalide (0, négatif, NaN) : on retombe sur des bornes raisonnables au lieu de diviser par zéro.
    let bpm = if bpm.is_finite() { bpm.clamp(10.0, 1000.0) } else { 120.0 };
    (60_000_000.0 / (bpm * MIDI_CLOCK_PPQN as f64)).round() as u64
}

/// Tempo estimé à partir d'intervalles mesurés entre impulsions (moyenne).
pub fn bpm_from_intervals(intervals_micros: &[u64]) -> Option<f64> {
    if intervals_micros.is_empty() {
        return None;
    }
    let mean = intervals_micros.iter().sum::<u64>() as f64 / intervals_micros.len() as f64;
    if mean <= 0.0 {
        return None;
    }
    Some(60_000_000.0 / (mean * MIDI_CLOCK_PPQN as f64))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clock_round_trip() {
        let i = clock_interval_micros(120.0);
        assert_eq!(i, 20_833);
        let bpm = bpm_from_intervals(&[i; 24]).unwrap();
        assert!((bpm - 120.0).abs() < 0.01);
    }

    #[test]
    fn invalid_tempo_does_not_overflow() {
        assert_eq!(clock_interval_micros(0.0), clock_interval_micros(10.0));
        assert_eq!(clock_interval_micros(-5.0), clock_interval_micros(10.0));
        assert_eq!(clock_interval_micros(f64::NAN), clock_interval_micros(120.0));
        assert_eq!(bpm_from_intervals(&[0, 0]), None);
    }
}

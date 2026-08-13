#pragma once

enum class OccupancyState { Unknown, Available, Occupied };

class OccupancyTracker {
 public:
  OccupancyTracker(float enterCm, float exitCm, unsigned requiredReadings)
      : enterCm_(enterCm), exitCm_(exitCm), required_(requiredReadings) {}

  bool update(float distanceCm, bool valid) {
    if (!valid) { resetCandidate(); return false; }
    OccupancyState desired = desiredState(distanceCm);
    if (desired == OccupancyState::Unknown || desired == state_) { resetCandidate(); return false; }
    if (candidate_ != desired) { candidate_ = desired; candidateCount_ = 1; }
    else { ++candidateCount_; }
    if (candidateCount_ < required_) return false;
    state_ = candidate_;
    resetCandidate();
    return true;
  }

  OccupancyState state() const { return state_; }
  unsigned candidateCount() const { return candidateCount_; }

 private:
  OccupancyState desiredState(float distanceCm) const {
    if (distanceCm <= enterCm_) return OccupancyState::Occupied;
    if (distanceCm > exitCm_) return OccupancyState::Available;
    return OccupancyState::Unknown;
  }
  void resetCandidate() { candidate_ = OccupancyState::Unknown; candidateCount_ = 0; }

  float enterCm_;
  float exitCm_;
  unsigned required_;
  OccupancyState state_ = OccupancyState::Unknown;
  OccupancyState candidate_ = OccupancyState::Unknown;
  unsigned candidateCount_ = 0;
};

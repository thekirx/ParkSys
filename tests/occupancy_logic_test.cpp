#include <cassert>
#include <iostream>
#include "../firmware/occupancy_logic.h"

int main() {
  OccupancyTracker tracker(20.0f, 24.0f, 3);
  assert(tracker.state() == OccupancyState::Unknown);
  tracker.update(80, true); tracker.update(80, true);
  assert(tracker.state() == OccupancyState::Unknown);
  assert(tracker.update(80, true));
  assert(tracker.state() == OccupancyState::Available);

  tracker.update(12, true); tracker.update(12, true);
  assert(tracker.state() == OccupancyState::Available);
  assert(tracker.update(12, true));
  assert(tracker.state() == OccupancyState::Occupied);
  for (int i = 0; i < 100; ++i) {
    assert(!tracker.update(12, true));
    assert(tracker.state() == OccupancyState::Occupied);
  }
  tracker.update(22, true); tracker.update(22, true); tracker.update(22, true);
  assert(tracker.state() == OccupancyState::Occupied);
  tracker.update(100, false); tracker.update(100, false); tracker.update(100, false);
  assert(tracker.state() == OccupancyState::Occupied);
  tracker.update(25, true); tracker.update(25, true);
  assert(tracker.state() == OccupancyState::Occupied);
  assert(tracker.update(25, true));
  assert(tracker.state() == OccupancyState::Available);
  std::cout << "occupancy logic tests passed\n";
}

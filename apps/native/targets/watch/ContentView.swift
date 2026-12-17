//
//  ContentView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

struct ContentView: View {
  @ObservedObject var store: WatchScheduleStore
  @State private var path: [WatchRoute] = []

  var body: some View {
    // NavigationStack OUTSIDE the TimelineView: with the stack inside, the
    // minute tick that changed the root branch (con started, snapshot
    // emptied) rebuilt the stack and popped the reader out of a detail
    // screen. `.everyMinute` aligns ticks to the minute boundary and is the
    // cadence the system throttles correctly in Always On.
    NavigationStack(path: $path) {
      TimelineView(WatchHomeSchedule(snapshot: store.displayedSnapshot)) { context in
        WatchRootView(
          snapshot: store.displayedSnapshot,
          now: context.date,
          isUsingSavedSchedule: store.isUsingSavedSchedule(at: context.date),
          snapshotDate: store.snapshotDate,
          downloadID: store.library.activeDownload?.id
        )
        // A newly chosen plan opens at its countdown, even if the old one
        // was scrolled all the way down to My Conventions.
        .id(store.library.selection)
      }
      // Registered once, outside the TimelineView closure. Each destination
      // runs its own minute timeline against the store, so a pushed screen
      // stays live without depending on the root re-creating it.
      .navigationDestination(for: WatchRoute.self) { route in
        WatchRouteView(store: store, route: route, path: $path)
      }
    }
    // Use the app language when synced, otherwise the Watch's preferred locale.
    .environment(\.locale, store.snapshot.locale)
    .environment(\.watchDownloadID, store.library.activeDownload?.id)
    .alert(store.libraryError ?? "", isPresented: Binding(
      get: { store.libraryError != nil },
      set: { if !$0 { store.libraryError = nil } }
    )) {
      if store.libraryError == store.snapshot.strings.library.loadError {
        Button(store.snapshot.strings.library.retry) { store.loadLibrary() }
      }
    }
    // A complication tap: the panel the card named, over the home screen, or
    // the home screen alone for a card without one. Without this the app came
    // forward on whatever screen it was last left on.
    .onOpenURL { url in
      guard let link = ConPawsWatchLink(url: url) else { return }
      path = WatchRoute.path(opening: link, in: store.displayedSnapshot)
    }
    .onChange(of: store.snapshot.generatedAtMs) { prune() }
    .onChange(of: store.library) { prune() }
  }

  private func prune() {
    let pruned = WatchRoute.pruned(path, against: store.displayedSnapshot,
      phone: store.snapshot, library: store.library)
    if pruned != path { path = pruned }
  }
}

/// Minute ticks, plus a panel boundary that arrives sooner. Always On keeps
/// the minute cadence; the extra dates are only while the wrist is up.
private struct WatchHomeSchedule: TimelineSchedule {
  let snapshot: ConPawsSnapshot

  func entries(from startDate: Date, mode: TimelineScheduleMode) -> AnySequence<Date> {
    let allowBoundaries = mode != .lowFrequency
    return AnySequence(
      sequence(first: startDate) { previous in
        WatchHomeRefresh.nextDate(
          after: previous, snapshot: snapshot, allowBoundaries: allowBoundaries
        )
      }
    )
  }
}

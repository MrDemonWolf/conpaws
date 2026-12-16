//
//  WatchRouteView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// A pushed screen, re-resolved against the store every minute.
struct WatchRouteView: View {
  @ObservedObject var store: WatchScheduleStore
  let route: WatchRoute
  @Binding var path: [WatchRoute]

  var body: some View {
    switch route {
    case .conventions:
      WatchConventionsView(store: store, path: $path)
    case .catalog:
      WatchCatalogView(store: store, path: $path)
    case .phone(let id):
      if let convention = store.snapshot.conventions.first(where: { $0.id == id }) {
        WatchConventionView(store: store, path: $path, convention: convention)
      }
    case .download(let id):
      if let entry = store.library.downloads.first(where: { $0.id == id }) {
        WatchConventionView(store: store, path: $path, convention: entry.localized(in: store.snapshot.locale),
          download: entry)
      }
    case .program(let id):
      WatchProgramView(store: store, downloadID: id)
    case .session(let id, let eventID), .downloadEvent(let id, let eventID):
      WatchSessionView(store: store, downloadID: id, eventID: eventID)
    case .today:
      TimelineView(.everyMinute) { context in
        let snapshot = store.displayedSnapshot
        TodayListView(
          schedule: WatchScheduleProjection(snapshot: snapshot, now: context.date),
          strings: snapshot.strings
        )
      }
    case .event(let conventionID, let eventID), .phoneEvent(let conventionID, let eventID):
      if case .event = route, let download = store.library.activeDownload {
        WatchSessionView(store: store, downloadID: download.id, eventID: eventID)
      } else {
        phoneDetail(conventionID, eventID, isOption: false)
      }
    case .option(let conventionID, let eventID):
      phoneDetail(conventionID, eventID, isOption: true)
    }
  }

  private func phoneDetail(_ conventionID: String, _ eventID: String, isOption: Bool) -> some View {
    TimelineView(.everyMinute) { context in
      let snapshot = store.snapshot
      if let found = snapshot.event(id: eventID, in: conventionID) {
        EventDetailView(
          event: found.event,
          convention: found.convention,
          now: context.date,
          strings: snapshot.strings,
          planAction: planAction(.remove, found.event, found.convention, now: context.date),
          confirmsSaved: isOption
        )
      } else if isOption, let found = snapshot.option(id: eventID, in: conventionID) {
        EventDetailView(
          event: found.event,
          convention: found.convention,
          now: context.date,
          strings: snapshot.strings,
          planAction: planAction(.add, found.event, found.convention, now: context.date)
        )
      } else if let found = snapshot.withdrawnEvent(id: eventID, in: conventionID) {
        withdrawnDetail(found.withdrawn, in: found.convention, snapshot: snapshot, now: context.date)
      }
    }
  }

  /// A saved panel the convention withdrew: marked, and offering only to
  /// remove it, never to add it.
  private func withdrawnDetail(
    _ withdrawn: ConPawsWithdrawnEvent,
    in convention: ConPawsConventionSnapshot,
    snapshot: ConPawsSnapshot,
    now: Date
  ) -> some View {
    EventDetailView(
      event: withdrawn.event,
      convention: convention,
      now: now,
      strings: snapshot.strings,
      planAction: planAction(.remove, withdrawn.event, convention, now: now),
      // The stored snapshot holds only rows with a known status; any
      // withdrawal is at least off the schedule.
      withdrawnStatus: withdrawn.status ?? .removed
    )
  }

  private func planAction(
    _ kind: WatchPlanAction.Kind,
    _ event: ConPawsEventSnapshot,
    _ convention: ConPawsConventionSnapshot,
    now: Date
  ) -> WatchPlanAction {
    WatchPlanAction(
      kind: kind,
      // Either direction: a remove waiting on the phone also blocks an add.
      isPending: store.pendingAction(for: event.id, now: now) != nil
    ) { [store] in
      store.send(kind == .add ? .save : .remove, event: event, convention: convention)
    }
  }
}

//
//  WatchSessionView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// A local download has its own picks. Its public ids and tap results never
/// participate in the phone's pending WatchConnectivity command queue.
struct WatchSessionView: View {
  @ObservedObject var store: WatchScheduleStore
  let downloadID: String
  let eventID: String

  private enum Phase {
    case loading
    case loaded(UUID, ConPawsEventSnapshot)
    case failed(UUID)
    case withdrawn(UUID, ConPawsWithdrawnEvent.Status)
  }

  @State private var phase: Phase = .loading
  /// The panel this screen just added. Opening one that was already saved
  /// must not show the confirmation or announce "Saved".
  @State private var justSavedID: String?

  var body: some View {
    let words = store.snapshot.strings.library
    if let download = store.library.downloads.first(where: { $0.id == downloadID }) {
      if let withdrawn = download.convention.withdrawn?.first(where: { $0.id == eventID }) {
        detail(withdrawn.event, in: download, saved: true, status: withdrawn.status)
      } else if let saved = download.convention.events.first(where: { $0.id == eventID }) {
        // Saved panels stay readable even if a program file is unavailable.
        detail(saved, in: download, saved: true)
      } else {
        switch phase {
        case .loaded(let id, let event) where id == download.fileID:
          detail(event, in: download, saved: false)
        case .failed(let id) where id == download.fileID:
          WatchProgramNotice(store: store, download: download, reason: .unreadable)
        case .withdrawn(let id, let status) where id == download.fileID:
          CenteredScrollView {
            Text(store.snapshot.strings.withdrawnStrings.label(for: status))
          }
        default:
          ProgressView(words.loading)
            .task(id: download.fileID) {
              do {
                let program = try await store.program(for: download)
                let session = program.sessions.first { $0.id == eventID }
                try Task.checkCancellation()
                if let session, !session.isCancelled {
                  phase = .loaded(download.fileID, session.event)
                } else {
                  phase = .withdrawn(download.fileID, session == nil ? .removed : .cancelled)
                }
              } catch {
                if !Task.isCancelled { phase = .failed(download.fileID) }
              }
            }
        }
      }
    }
  }

  private func detail(
    _ event: ConPawsEventSnapshot, in download: WatchDownload, saved: Bool,
    status: ConPawsWithdrawnEvent.Status? = nil
  ) -> some View {
    TimelineView(.everyMinute) { context in
      EventDetailView(event: event, convention: download.convention,
        now: context.date, strings: store.snapshot.strings,
        planAction: WatchPlanAction(kind: saved ? .remove : .add, isPending: false, isLocal: true) {
          justSavedID = saved ? nil : event.id
          store.edit(event, in: download, save: !saved)
        },
        confirmsSaved: justSavedID == event.id && saved && status == nil,
        withdrawnStatus: status)
    }
  }
}

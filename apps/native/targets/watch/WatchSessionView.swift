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
    case failed
  }

  @State private var phase: Phase = .loading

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
        case .failed:
          CenteredScrollView {
            VStack {
              Text(words.loadError)
              Button(words.retry) { phase = .loading }
            }
          }
        default:
          ProgressView(words.loading)
            .task(id: download.fileID) {
              do {
                let program = try await store.program(for: download)
                guard let session = program.sessions.first(where: { $0.id == eventID && !$0.isCancelled })
                else { phase = .failed; return }
                try Task.checkCancellation()
                phase = .loaded(download.fileID, session.event)
              } catch {
                if !Task.isCancelled { phase = .failed }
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
          store.edit(event, in: download, save: !saved)
        },
        confirmsSaved: saved && status == nil, withdrawnStatus: status)
    }
  }
}

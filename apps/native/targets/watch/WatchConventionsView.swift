//
//  WatchConventionsView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

extension EnvironmentValues {
  @Entry var watchDownloadID: String? = nil
}

/// Always a visible route out of the current plan, even before the first sync.
struct WatchLibraryLinks: View {
  @Environment(\.watchDownloadID) private var downloadID
  let strings: ConPawsStrings

  var body: some View {
    VStack(spacing: WatchMetrics.cardSpacing) {
      if let downloadID {
        link(.program(downloadID), strings.library.allEvents, "list.bullet")
      }
      link(.conventions, strings.library.myConventions, "calendar")
    }
  }

  private func link(_ route: WatchRoute, _ title: String, _ symbol: String) -> some View {
    NavigationLink(value: route) {
      Label(title, systemImage: symbol)
        .font(.body)
        .fixedSize(horizontal: false, vertical: true)
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .padding(.horizontal, WatchMetrics.cardInset)
        .padding(.vertical, 4)
        .cardBackground(.quaternary)
        .contentShape(.rect)
    }
    .buttonStyle(.plain)
  }
}

struct WatchConventionsView: View {
  @ObservedObject var store: WatchScheduleStore
  @Binding var path: [WatchRoute]

  var body: some View {
    let words = store.snapshot.strings.library
    let source = store.library.resolved(in: store.snapshot)
    List {
      if !store.snapshot.conventions.isEmpty {
        Section(words.fromPhone) {
          ForEach(store.snapshot.conventions) { convention in
            row(convention, route: .phone(convention.id), selected: source == .phone(convention.id))
          }
          Button {
            if store.choose(.automatic) { path.removeAll() }
          } label: {
            VStack(alignment: .leading, spacing: 3) {
              if source == .automatic {
                Label(words.automatic, systemImage: "checkmark")
              } else {
                Text(words.automatic)
              }
              Text(words.automaticHint).font(.footnote).foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)
          }
          .accessibilityAddTraits(source == .automatic ? .isSelected : [])
        }
      }
      Section {
        ForEach(store.library.downloads) { download in
          row(download.localized(in: store.snapshot.locale), route: .download(download.id),
            selected: source == .download(download.id))
        }
        NavigationLink(value: WatchRoute.catalog) {
          Label(words.findConvention, systemImage: "magnifyingglass")
            .foregroundStyle(Color.accentColor)
            .frame(minHeight: 44)
        }
      } header: {
        if !store.library.downloads.isEmpty { Text(words.onWatch) }
      } footer: {
        if store.snapshot.conventions.isEmpty { Text(words.syncHint) }
      }
    }
    .lineLimit(nil)
    .navigationTitle(words.conventionsTitle)
  }

  private func row(_ convention: ConPawsConventionSnapshot, route: WatchRoute, selected: Bool) -> some View {
    NavigationLink(value: route) {
      VStack(alignment: .leading, spacing: 3) {
        Text(verbatim: convention.name).font(.headline)
        Text(convention.dateRangeLabel).font(.footnote).foregroundStyle(.secondary)
        if selected {
          Label(store.snapshot.strings.library.showingNow, systemImage: "checkmark.circle.fill")
            .font(.footnote).foregroundStyle(Color.accentColor)
        }
      }
      .fixedSize(horizontal: false, vertical: true)
      .frame(minHeight: 44)
      .accessibilityElement(children: .combine)
    }
    .accessibilityAddTraits(selected ? .isSelected : [])
  }
}

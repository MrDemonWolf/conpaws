//
//  TodayRow.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

extension View {
  /// Keep the last line clear of the case's curved edge when scrolling
  /// reaches the end of a schedule, including at accessibility sizes.
  func watchScheduleList() -> some View {
    listStyle(.plain)
      .environment(\.defaultMinListRowHeight, WatchMetrics.gapHeight)
      .contentMargins(.bottom, WatchMetrics.cardInset * 2, for: .scrollContent)
  }
}

struct TodayRow: View {
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize
  @Environment(\.redactionReasons) private var redactionReasons
  let row: WatchTodayRow
  let route: WatchRoute
  let timeRange: String
  let isRunning: Bool
  let hasEnded: Bool
  let strings: ConPawsStrings

  private var event: ConPawsEventSnapshot { row.event }
  private var isWithdrawn: Bool { row.status != nil }
  private var withdrawnLabel: String? { row.status.map(strings.withdrawnStrings.label(for:)) }

  var body: some View {
    NavigationLink(value: route) { content }
      // A custom label replaces privacySensitive text. Only speak the clock
      // wrist-down, and never send a wearer to a withdrawn panel's room.
      .accessibilityLabel(
        redactionReasons.contains(.privacy)
          ? timeRange
          : [event.title, timeRange, isWithdrawn ? nil : event.shortPlace]
            .compactMap { $0 }
            .joined(separator: ", ")
      )
      // The accent bar, check and cross are hidden from VoiceOver.
      .accessibilityValue(withdrawnLabel ?? (isRunning ? strings.now : hasEnded ? strings.ended : ""))
  }

  private var content: some View {
    HStack(spacing: 6) {
      if isRunning {
        // Mockup frame 2: the running event is marked, not styled by
        // color alone — a bar plus the accent both carry it.
        RoundedRectangle(cornerRadius: 1.5, style: .continuous)
          .fill(Color.accentColor)
          .frame(width: 3)
          .accessibilityHidden(true)
      }
      VStack(alignment: .leading, spacing: dynamicTypeSize.isAccessibilitySize ? 0 : 2) {
        Text(event.title)
          // Struck through as well as labelled below, so a withdrawn panel
          // never reads as one still on.
          .strikethrough(isWithdrawn)
          .font(.body.weight(.semibold))
          .foregroundStyle(
            hasEnded || isWithdrawn ? HierarchicalShapeStyle.secondary : HierarchicalShapeStyle.primary
          )
          .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
          .privacySensitive()
        if let withdrawnLabel {
          // The status in words beside its symbol, and readable wrist-down:
          // it says nothing about which panel it was.
          Label {
            Text(withdrawnLabel)
          } icon: {
            Image(systemName: "xmark.circle")
              .accessibilityHidden(true)
          }
          .font(.caption2.bold())
        }
        HStack(spacing: 3) {
          // Ended rows carry a check as well as the dimmer title, by the same
          // rule as the running bar: state is never shown by color alone. A
          // withdrawn panel never ran, so it gets none.
          if hasEnded, !isWithdrawn {
            Image(systemName: "checkmark")
              .accessibilityHidden(true)
          }
          Text(timeRange)
        }
        .font(.caption2)
        .foregroundStyle(isRunning ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.secondary))
        // A withdrawn panel's room is nowhere to go; its detail screen still
        // names it.
        if !isWithdrawn, let place = event.shortPlace {
          Text(place)
            .font(.caption2)
            .foregroundStyle(.secondary)
            .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
            .privacySensitive()
        }
      }
    }
    .frame(minHeight: 44, alignment: .leading)
  }
}

/// A non-interactive pause in the list. The same label carries the meaning
/// for VoiceOver without relying on color or the cup, arrow, or warning icon.
struct WatchGapLabel: View {
  @Environment(\.redactionReasons) private var redactionReasons
  let gap: WatchAgendaGap
  let words: WatchLibraryStrings

  private var appearance: (symbol: String, style: AnyShapeStyle) {
    switch gap {
    case .free: ("cup.and.saucer", AnyShapeStyle(.secondary))
    case .backToBack: ("arrow.right", AnyShapeStyle(.secondary))
    case .overlap: ("exclamationmark.triangle", AnyShapeStyle(.orange))
    }
  }

  var body: some View {
    let label = words.label(for: gap, hideTitles: redactionReasons.contains(.privacy))
    let (symbol, color) = appearance
    HStack(spacing: 6) {
      Image(systemName: symbol).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 0) {
        Text(verbatim: words.label(for: gap, hideTitles: true))
        if case .overlap(_, let title?) = gap {
          Text(verbatim: title).privacySensitive()
        }
      }
      .fixedSize(horizontal: false, vertical: true)
    }
    .font(.caption)
    .foregroundStyle(color)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
    .listRowInsets(EdgeInsets(top: 1, leading: WatchMetrics.cardInset, bottom: 1, trailing: 4))
    .listRowBackground(Color.clear)
  }
}

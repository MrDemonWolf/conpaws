//
//  EventCard.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

struct EventCard<Detail: View>: View {
  @Environment(\.redactionReasons) private var redactionReasons
  let eyebrow: String
  let event: ConPawsEventSnapshot
  let conventionID: String
  var accented = true
  /// Where the card leads; a saved event's detail unless told otherwise.
  var route: WatchRoute?
  @ViewBuilder var detail: Detail

  var body: some View {
    NavigationLink(value: route ?? WatchRoute.event(conventionID: conventionID, eventID: event.id)) {
      HStack(spacing: 6) {
        VStack(alignment: .leading, spacing: 2) {
          Text(eyebrow)
            .font(.caption2.weight(.medium))
            .foregroundStyle(accented ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.secondary))
          Text(event.title)
            .font(.body.weight(.semibold))
            .privacySensitive()
            .accessibilityHidden(redactionReasons.contains(.privacy))
          detail
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
        .lineLimit(nil)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        Image(systemName: "chevron.forward")
          .font(.caption.bold())
          .foregroundStyle(.secondary)
          .accessibilityHidden(true)
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 7)
      .cardBackground(.quaternary, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .combine)
  }
}

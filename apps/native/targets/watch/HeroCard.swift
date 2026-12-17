//
//  HeroCard.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// One tap target for the countdown, event title and directions. Only event
/// details are private so the wearer can still read times with the wrist down.
struct HeroCard<Value: View, Detail: View>: View {
  @Environment(\.redactionReasons) private var redactionReasons
  let event: ConPawsEventSnapshot
  let conventionID: String
  @ViewBuilder var value: Value
  @ViewBuilder var detail: Detail

  var body: some View {
    NavigationLink(value: WatchRoute.event(conventionID: conventionID, eventID: event.id)) {
      VStack(spacing: 4) {
        value
          .foregroundStyle(Color.accentColor)
        Text(event.title)
          .font(.title3.bold())
          .allowsTightening(true)
          .privacySensitive()
          // The combined card label would otherwise keep speaking the title
          // after Always On has redacted it.
          .accessibilityHidden(redactionReasons.contains(.privacy))
        VStack(spacing: 3) {
          detail
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(Color.primary.opacity(0.82))
      }
      .multilineTextAlignment(.center)
      .lineLimit(nil)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, minHeight: 44)
      .padding(.horizontal, 4)
      .padding(.bottom, 4)
      .contentShape(.rect(cornerRadius: WatchMetrics.cornerRadius))
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .combine)
  }
}

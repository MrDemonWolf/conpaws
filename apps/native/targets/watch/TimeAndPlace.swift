//
//  TimeAndPlace.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// Keep the room separate from the clock so wrist-down privacy never
/// redacts the convention-local time or its day label.
struct TimeAndPlace: View {
  let time: String
  let place: String?
  var showsBell = false

  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 4) {
        symbol
        if let place {
          Text(place).privacySensitive()
          Text(verbatim: "·").accessibilityHidden(true)
        }
        Text(time)
      }
      .lineLimit(1)
      .fixedSize()

      VStack(spacing: 2) {
        if let place {
          HStack(spacing: 4) {
            symbol
            Text(place).privacySensitive()
          }
          Text(time)
        } else {
          HStack(spacing: 4) {
            symbol
            Text(time)
          }
        }
      }
      .lineLimit(nil)
      .fixedSize(horizontal: false, vertical: true)
    }
  }

  @ViewBuilder private var symbol: some View {
    if showsBell || place != nil {
      Image(systemName: showsBell ? "bell.fill" : "mappin.circle")
        .foregroundStyle(Color.accentColor)
        .accessibilityHidden(true)
    }
  }
}

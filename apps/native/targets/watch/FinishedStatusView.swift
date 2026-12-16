//
//  FinishedStatusView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// The finished state's message, centered under the header.
struct FinishedStatusView: View {
  @Environment(\.watchDownloadID) private var downloadID
  let convention: ConPawsConventionSnapshot
  let now: Date
  let strings: ConPawsStrings

  var body: some View {
    VStack(spacing: 6) {
      Image(systemName: "checkmark.circle")
        .font(.title2)
        .foregroundStyle(Color.accentColor)
        .accessibilityHidden(true)
      Text(strings.finishedTitle)
        .font(.headline)
      if convention.endDate > now, downloadID == nil {
        Text(strings.openOnIphone)
          .font(.caption)
          .foregroundStyle(.secondary)
      }
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity)
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}

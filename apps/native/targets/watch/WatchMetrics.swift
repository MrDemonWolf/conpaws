//
//  WatchMetrics.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation

/// Shared measurements, so the header, the section labels and the text inside
/// the cards start at one leading edge.
enum WatchMetrics {
  /// Short separators leave room for 44-point event buttons.
  static let gapHeight: CGFloat = 24

  /// A card's inner horizontal padding, and the inset of every label between
  /// cards.
  static let cardInset: CGFloat = 10
  static let cardSpacing: CGFloat = 10
  static let cornerRadius: CGFloat = 12
}

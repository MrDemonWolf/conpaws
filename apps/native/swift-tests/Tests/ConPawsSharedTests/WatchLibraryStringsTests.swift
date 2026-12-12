//
//  WatchLibraryStringsTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

struct WatchLibraryStringsTests {
  @Test(arguments: ConPawsLanguage.allCases)
  func libraryFollowsTheAppsLanguage(language: ConPawsLanguage) {
    let library = ConPawsStrings.resolve(language.rawValue).library
    let english = ConPawsStrings.english.library
    #expect(library.language == language)
    for (text, original) in zip(library.labels + library.messages, english.labels + english.messages) {
      #expect(!text.isEmpty)
      #expect(text == text.trimmingCharacters(in: .whitespacesAndNewlines))
      #expect(!text.contains("%"))
      if language != .en {
        #expect(text != original, "\(language.rawValue) still reads “\(original)”")
      }
    }
  }

  @Test(arguments: ConPawsLanguage.allCases)
  func sourceAndDestructiveActionsAreDistinct(language: ConPawsLanguage) {
    let library = ConPawsStrings.table(for: language).library
    // Czech inflects the name in “z iPhonu”.
    let phone = language == .cs ? "iPhonu" : "iPhone"
    #expect(library.fromPhone.contains(phone))
    #expect(library.automaticHint.contains(phone))
    #expect(library.chooseHint.contains(phone))
    #expect(library.fromPhone != library.onWatch)
    #expect(library.remove != library.deleteDownload)
    #expect(library.downloadHint != library.deleteHint)
    #expect(library.noPlan != library.noEvents)
    #expect(library.offline != library.storageError)
  }

  @Test(arguments: ConPawsLanguage.allCases)
  func shortLabelsAndExplanations(language: ConPawsLanguage) {
    let library = ConPawsStrings.table(for: language).library
    for label in library.labels {
      #expect(label.count <= 28, "\(language.rawValue) label: \(label)")
    }
    for message in library.messages {
      #expect(message.count <= 80, "\(language.rawValue) message: \(message)")
    }
  }

  @Test func regionalVariantsKeepTheirOwnScheduleTerms() {
    #expect(ConPawsStrings.resolve("es-MX").library.download == "Descargar horario")
    #expect(ConPawsStrings.resolve("es_ES").library.download == "Descargar agenda")
    #expect(ConPawsStrings.resolve("pt-BR").library.download == "Baixar programação")
    #expect(ConPawsStrings.resolve("pt-PT").library.download == "Transferir programa")
    #expect(ConPawsStrings.resolve("zh-Hant-HK").library.download == "下載行程")
    #expect(ConPawsStrings.resolve("zh-Hans").library.download == "下载日程")
  }

  @Test func englishExplainsWhereThePlanLives() {
    let library = ConPawsStrings.english.library
    #expect(library.automaticHint == "Show the next convention from your iPhone.")
    #expect(library.downloadHint == "This schedule and your picks stay on this Watch.")
    #expect(library.save == "Save on Watch")
    #expect(library.remove == "Remove from plan")
    #expect(library.deleteDownload == "Delete download")
    #expect(library.deleteHint == "This removes the schedule and its saved events from this Watch.")
  }
}

private extension WatchLibraryStrings {
  var labels: [String] {
    [
      myConventions, automatic, showOnWatch, showingNow, fromPhone, onWatch, findConvention,
      download, refresh, allEvents, save, remove, deleteDownload, stored, loading, updated, retry,
    ]
  }

  var messages: [String] {
    [
      automaticHint, downloadHint, offline, noConventions, noEvents, storageError, deleteHint,
      noPlan, chooseHint,
    ]
  }
}

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    SafeAreaProvider: ({ children }) => React.createElement(View, null, children),
    SafeAreaView: ({ children, ...props }) => React.createElement(View, props, children)
  };
});

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system/legacy", () => ({
  EncodingType: { Base64: "base64" },
  readAsStringAsync: jest.fn()
}));

import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import App from "./App";

describe("Darija Translator mobile screen", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    DocumentPicker.getDocumentAsync.mockReset();
    FileSystem.readAsStringAsync.mockReset();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  async function fillRequiredFields(text = "Good morning") {
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");
    await fireEvent.changeText(screen.getByLabelText("Text to translate"), text);
  }

  test("sends Basic-auth JSON and displays a successful translation", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ translation: "صباح الخير" })
    });
    await render(<App />);
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير"));
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe("http://10.0.2.2:8080/darija-translator-api/api/translate");
    expect(options.method).toBe("POST");
    expect(options.headers.Authorization).toBe("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk");
    expect(options.body).toBe(JSON.stringify({ text: "Good morning" }));
  });

  test("picks audio, sends it with Basic auth, and displays the detected text and translation", async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [{ name: "greeting.wav", mimeType: "audio/wav", size: 10, uri: "file:///greeting.wav" }]
    });
    FileSystem.readAsStringAsync.mockResolvedValue("YXVkaW8=");
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ transcription: "Good morning", translation: "صباح الخير" })
    });
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");

    await fireEvent.press(screen.getByText("Choose audio file"));
    await fireEvent.press(screen.getByText("Transcribe and translate"));

    await waitFor(() => expect(screen.getByLabelText("Detected text").props.children).toBe("Good morning"));
    expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير");
    expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith({
      type: ["audio/*"],
      copyToCacheDirectory: true
    });
    expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith("file:///greeting.wav", {
      encoding: FileSystem.EncodingType.Base64
    });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe("http://10.0.2.2:8080/darija-translator-api/api/translate/audio");
    expect(options.headers.Authorization).toBe("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk");
    expect(options.body).toBe(JSON.stringify({ audioBase64: "YXVkaW8=", mimeType: "audio/wav" }));
  });

  test("requires an audio file before making an audio request", async () => {
    await render(<App />);

    await fireEvent.press(screen.getByText("Transcribe and translate"));

    expect(screen.getByText("Choose an audio file to translate.")).toBeTruthy();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("rejects blank input without making an API request", async () => {
    await render(<App />);

    await fireEvent.press(screen.getByText("Translate to Darija"));

    expect(screen.getByText("Enter some text to translate.")).toBeTruthy();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("shows API authentication errors", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({})
    });
    await render(<App />);
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByText("Translation request failed (HTTP 401).")).toBeTruthy());
  });

  test("shows safe provider errors from the API contract", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => ({ code: "TRANSLATION_UNAVAILABLE", message: "The translation provider is unavailable." })
    });
    await render(<App />);
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByText("The translation provider is unavailable.")).toBeTruthy());
  });

  test("requires HTTPS for remote API endpoints", async () => {
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API endpoint"), "http://api.example.com/api/translate");
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByText("Use HTTPS for API servers outside this device.")).toBeTruthy());
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
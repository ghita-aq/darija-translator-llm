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

jest.mock("expo-audio", () => ({
  AudioModule: { requestRecordingPermissionsAsync: jest.fn() },
  RecordingPresets: { HIGH_QUALITY: {} },
  setAudioModeAsync: jest.fn(),
  useAudioRecorder: jest.fn()
}));
jest.mock("expo-file-system/legacy", () => ({
  EncodingType: { Base64: "base64" },
  deleteAsync: jest.fn(),
  readAsStringAsync: jest.fn()
}));

import { AudioModule, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import App from "./App";

const mockAudioRecorder = {
  prepareToRecordAsync: jest.fn(),
  record: jest.fn(),
  stop: jest.fn(),
  uri: "file:///recording.m4a"
};

describe("Darija Translator mobile screen", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    AudioModule.requestRecordingPermissionsAsync.mockReset();
    AudioModule.requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    setAudioModeAsync.mockReset();
    setAudioModeAsync.mockResolvedValue(undefined);
    useAudioRecorder.mockReturnValue(mockAudioRecorder);
    mockAudioRecorder.prepareToRecordAsync.mockReset();
    mockAudioRecorder.record.mockReset();
    mockAudioRecorder.stop.mockReset();
    FileSystem.deleteAsync.mockReset();
    FileSystem.deleteAsync.mockResolvedValue(undefined);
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

  test("records from the microphone and sends audio with Basic auth", async () => {
    FileSystem.readAsStringAsync.mockResolvedValue("YXVkaW8=");
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ transcription: "Good morning", translation: "صباح الخير" })
    });
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");

    await fireEvent.press(screen.getByText("Record voice"));
    expect(AudioModule.requestRecordingPermissionsAsync).toHaveBeenCalled();
    expect(mockAudioRecorder.prepareToRecordAsync).toHaveBeenCalled();
    expect(mockAudioRecorder.record).toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Stop recording and translate"));

    await waitFor(() => expect(screen.getByLabelText("Detected text").props.children).toBe("Good morning"));
    expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير");
    expect(mockAudioRecorder.stop).toHaveBeenCalled();
    expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith("file:///recording.m4a", {
      encoding: FileSystem.EncodingType.Base64
    });
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file:///recording.m4a", { idempotent: true });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe("http://10.0.2.2:8080/darija-translator-api/api/translate/audio");
    expect(options.headers.Authorization).toBe("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk");
    expect(options.body).toBe(JSON.stringify({ audioBase64: "YXVkaW8=", mimeType: "audio/mp4" }));
  });

  test("does not start recording when microphone permission is denied", async () => {
    AudioModule.requestRecordingPermissionsAsync.mockResolvedValue({ granted: false });
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");

    await fireEvent.press(screen.getByText("Record voice"));

    expect(screen.getByText("Microphone permission was denied. Allow microphone access and try again.")).toBeTruthy();
    expect(mockAudioRecorder.record).not.toHaveBeenCalled();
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
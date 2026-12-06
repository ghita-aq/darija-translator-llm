# Python client

This standard-library CLI client submits text or audio to the secured translation API and prints the returned Darija text. Audio mode also prints the detected transcript. It supports one-shot `--text` and `--audio` options or an interactive text prompt; no third-party packages are required.

## Configure and run

Install Python 3.10 or later. From the repository root, configure the client process and launch it:

```powershell
$env:API_URL = 'http://localhost:8080/darija-translator-api/api/translate'
$env:API_USERNAME = 'your-api-username'
$env:API_PASSWORD = 'your-api-password'
python clients/python/app.py
```

Enter text at the prompt, use `python clients/python/app.py --text 'Hello'` for one text translation, or use `python clients/python/app.py --audio 'clients\python\speech.wav'` to transcribe and translate an audio file. Audio must be a supported format and 10 MiB or smaller. Type `q` to exit the interactive text prompt. Remote API URLs must use HTTPS; HTTP is allowed only for loopback development endpoints.

Run the client tests from the repository root with `python -m unittest discover -s clients/python/tests -p 'test_*.py'`. The tests cover text and audio request formats, authentication, empty files, and safe API/network errors. The client reports input, configuration, authentication, provider, response-format, and network errors without printing credentials.
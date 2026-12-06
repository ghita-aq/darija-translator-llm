# Python client

This CLI client submits text or microphone-recorded speech to the secured translation API and prints the returned Darija text. Audio mode also prints the detected transcript. Install the microphone dependencies from `requirements.txt`; the audio recording is held in memory and no local audio file is needed.

## Configure and run

Install Python 3.10 or later. From the repository root, configure the client process and launch it:

```powershell
python -m pip install -r clients/python/requirements.txt
$env:API_URL = 'http://localhost:8080/darija-translator-api/api/translate'
$env:API_USERNAME = 'your-api-username'
$env:API_PASSWORD = 'your-api-password'
python clients/python/app.py
```

Enter text at the prompt, type `r` to start recording from the microphone and press Enter again to stop and send it, or type `q` to exit. Use `python clients/python/app.py --record` to record and translate once, or `python clients/python/app.py --text 'Hello'` for one text translation. The operating system may ask you to allow microphone access. Recordings are captured as WAV in memory and are limited to 10 MiB. Remote API URLs must use HTTPS; HTTP is allowed only for loopback development endpoints.

Run the client tests from the repository root with `python -m unittest discover -s clients/python/tests -p 'test_*.py'`. The tests cover text and audio request formats, microphone-to-WAV recording, authentication, empty recordings, and safe API/network errors. The client reports input, configuration, microphone, authentication, provider, response-format, and network errors without printing credentials.
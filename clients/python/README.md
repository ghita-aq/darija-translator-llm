# Python client

This standard-library CLI client submits JSON to the secured translation endpoint and prints the returned Darija text. It supports a one-shot `--text` option or an interactive prompt; no third-party packages are required.

## Configure and run

Install Python 3.10 or later. From the repository root, configure the client process and launch it:

```powershell
$env:API_URL = 'http://localhost:8080/darija-translator-api/api/translate'
$env:API_USERNAME = 'your-api-username'
$env:API_PASSWORD = 'your-api-password'
python clients/python/app.py
```

Enter text at the prompt, or use `python clients/python/app.py --text 'Hello'` for one translation. Type `q` to exit. Remote API URLs must use HTTPS; HTTP is allowed only for loopback development endpoints.

Run the client tests from the repository root with `python -m unittest discover -s clients/python/tests -p 'test_*.py'`. The client reports input, configuration, authentication, provider, response-format, and network errors without printing credentials.
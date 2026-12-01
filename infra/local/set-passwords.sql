-- Только для локального стека: на сервере пароли задают командой \password
ALTER ROLE app_migrator PASSWORD :'password';
ALTER ROLE app_runtime PASSWORD :'password';
ALTER ROLE app_backup PASSWORD :'password';

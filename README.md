# Shared Expenses & Receipt Settlement Engine (Splitwise + UPI)

## Quick Start

1. Extract this ZIP and open the `splitwise-upi` folder in **VS Code**.
2. Make sure **Docker Desktop** is running.
3. Open a terminal in VS Code (`Ctrl + ~`) and start MySQL:
   ```bash
   docker compose up -d
   ```
4. Start the Spring Boot backend:
   ```bash
   cd backend
   mvn spring-boot:run
   ```
5. Verify it works by opening: `http://localhost:8080/api/health`

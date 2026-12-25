# Stage 1: Build the JAR
FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn dependency:go-offline -B
COPY src ./src
RUN mvn clean package -DskipTests

# Stage 2: Runtime with Java 21 + Tesseract 5 OCR
FROM eclipse-temurin:21-jre-noble
WORKDIR /app

# Install native Tesseract 5 OCR + Leptonica + English language pack
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        tesseract-ocr \
        tesseract-ocr-eng \
        libtesseract-dev \
        libleptonica-dev && \
    rm -rf /var/lib/apt/lists/*

COPY --from=build /app/target/*.jar app.jar
COPY tessdata ./tessdata

ENV TESSDATA_PREFIX=/app/tessdata

# Render injects the PORT env variable (default 8080 locally)
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "java -Xmx384m -Djna.library.path=/usr/lib/x86_64-linux-gnu -Dserver.port=${PORT:-8080} -jar app.jar"]
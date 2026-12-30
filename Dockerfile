# syntax=docker/dockerfile:1

# 1. Build. The libraries are downloaded first, so that a change in the code doesn't download them again
FROM maven:3-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml ./
COPY engine/pom.xml engine/
COPY desktop/pom.xml desktop/
COPY web/pom.xml web/
RUN mvn -B -q -pl engine,web dependency:go-offline -DexcludeGroupIds=cytech.cypath
COPY engine/src engine/src
COPY web/src web/src
RUN mvn -B -q -pl engine,web package \
    && java -Djarmode=tools -jar web/target/cypath-web.jar extract --layers --launcher --destination /app

# 2. Run. Only Java and the site, with a user that can only write in /data
FROM eclipse-temurin:25-jre-alpine
RUN adduser -S -D -H -u 10001 cypath && install -d -o cypath /data
WORKDIR /app
COPY --from=build /app/dependencies/ ./
COPY --from=build /app/spring-boot-loader/ ./
COPY --from=build /app/application/ ./
USER cypath
EXPOSE 8080
ENV DATA_DIR=/data
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70"
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD wget -q -O /dev/null http://127.0.0.1:8080/actuator/health || exit 1
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]

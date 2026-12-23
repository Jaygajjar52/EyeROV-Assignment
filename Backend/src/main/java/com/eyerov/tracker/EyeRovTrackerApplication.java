package com.eyerov.tracker;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class EyeRovTrackerApplication {

    public static void main(String[] args) {
        SpringApplication.run(EyeRovTrackerApplication.class, args);
    }
}

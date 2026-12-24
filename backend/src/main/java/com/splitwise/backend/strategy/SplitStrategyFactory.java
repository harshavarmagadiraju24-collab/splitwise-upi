package com.splitwise.backend.strategy;

import com.splitwise.backend.entity.SplitType;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;

@Component
public class SplitStrategyFactory {

    private final Map<SplitType, SplitStrategy> strategies = new EnumMap<>(SplitType.class);

    public SplitStrategyFactory(List<SplitStrategy> strategyList) {
        for (SplitStrategy strategy : strategyList) {
            strategies.put(strategy.getType(), strategy);
        }
    }

    public SplitStrategy getStrategy(SplitType splitType) {
        SplitStrategy strategy = strategies.get(splitType);
        if (strategy == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported split type: " + splitType);
        }
        return strategy;
    }
}
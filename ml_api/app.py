from flask import Flask, request, jsonify
import numpy as np
from sklearn.ensemble import RandomForestRegressor
import joblib
import os

app = Flask(__name__)

# Global model variable
model = None

# Load or create a model
def load_or_create_model():
    global model
    model_path = 'egfr_model.pkl'
    
    if os.path.exists(model_path):
        # Load existing model
        model = joblib.load(model_path)
        print("Model loaded successfully")
    else:
        # Create and train a simple model for demonstration
        print("Creating demonstration model...")
        create_demo_model()
        
def create_demo_model():
    global model
    # Create a simple Random Forest model for demonstration
    # In a real scenario, this would be trained on actual kidney function data
    
    # Generate synthetic training data
    np.random.seed(42)
    n_samples = 1000
    
    # Features: bioimpedance values, heart rate, temperature, etc.
    X = np.random.rand(n_samples, 7)
    X[:, 0] = X[:, 0] * 100 + 300  # bioimpedance 1kHz (300-400 ohms)
    X[:, 1] = X[:, 1] * 100 + 270  # bioimpedance 10kHz (270-370 ohms)
    X[:, 2] = X[:, 2] * 100 + 230  # bioimpedance 100kHz (230-330 ohms)
    X[:, 3] = X[:, 3] * 100 + 200  # bioimpedance 200kHz (200-300 ohms)
    X[:, 4] = X[:, 4] * 100 + 50   # heart rate (50-150 bpm)
    X[:, 5] = X[:, 5] * 5 + 35     # temperature (35-40 Celsius)
    X[:, 6] = X[:, 6] * 50         # motion (0-50 mg)
    
    # Target: eGFR values (5-120 mL/min/1.73m²)
    # Create a realistic relationship between features and eGFR
    y = (
        120 - 
        (X[:, 0] - 350) * 0.1 -  # Higher impedance correlates with lower eGFR
        (X[:, 1] - 320) * 0.15 -
        (X[:, 2] - 280) * 0.2 -
        (X[:, 3] - 250) * 0.25 -
        (X[:, 4] - 100) * 0.3 -  # Higher heart rate correlates with lower eGFR
        (X[:, 5] - 37.5) * 5 +   # Higher temperature correlates with lower eGFR
        (X[:, 6]) * 0.2 +        # More motion correlates with higher eGFR
        np.random.normal(0, 5, n_samples)  # Add some noise
    )
    
    # Ensure eGFR values are within realistic range
    y = np.clip(y, 5, 120)
    
    # Train the model
    model = RandomForestRegressor(n_estimators=100, random_state=42)
    model.fit(X, y)
    
    # Save the model
    joblib.dump(model, 'egfr_model.pkl')
    print("Demonstration model created and saved")

# Health check endpoint
@app.route('/', methods=['GET'])
def health_check():
    return jsonify({
        "status": "healthy",
        "service": "eGFR Prediction API",
        "version": "1.0.0"
    })

# Prediction endpoint
@app.route('/predict', methods=['POST'])
def predict_egfr():
    global model
    
    try:
        # Get the JSON data from the request
        data = request.get_json()
        
        # Validate required fields
        required_fields = [
            'bioimpedance_1khz', 'bioimpedance_10khz', 'bioimpedance_100khz', 
            'bioimpedance_200khz', 'heart_rate', 'temperature', 'motion'
        ]
        
        for field in required_fields:
            if field not in data:
                return jsonify({
                    "error": f"Missing required field: {field}"
                }), 400
        
        # Extract features
        features = np.array([[
            float(data['bioimpedance_1khz']),
            float(data['bioimpedance_10khz']),
            float(data['bioimpedance_100khz']),
            float(data['bioimpedance_200khz']),
            float(data['heart_rate']),
            float(data['temperature']),
            float(data['motion'])
        ]])
        
        # Make prediction
        predicted_egfr = model.predict(features)[0]
        
        # Determine kidney status based on eGFR
        if predicted_egfr >= 90:
            kidney_status = "Normal"
            risk_level = "Low"
        elif predicted_egfr >= 60:
            kidney_status = "Mildly Reduced"
            risk_level = "Low"
        elif predicted_egfr >= 30:
            kidney_status = "Moderately Reduced"
            risk_level = "Medium"
        elif predicted_egfr >= 15:
            kidney_status = "Severely Reduced"
            risk_level = "High"
        else:
            kidney_status = "Kidney Failure"
            risk_level = "Very High"
        
        # Confidence score (simplified for demo)
        confidence_score = 92.5  # In a real model, this would be calculated properly
        
        # Return prediction results
        return jsonify({
            "success": True,
            "prediction": {
                "egfr": round(predicted_egfr, 2),
                "kidney_status": kidney_status,
                "confidence_score": confidence_score,
                "risk_level": risk_level
            },
            "recommendations": {
                "primary": get_primary_recommendation(kidney_status),
                "secondary": get_secondary_recommendations(kidney_status),
                "next_test_schedule": get_next_test_schedule(kidney_status)
            }
        })
        
    except Exception as e:
        return jsonify({
            "error": f"Prediction failed: {str(e)}"
        }), 500

def get_primary_recommendation(kidney_status):
    recommendations = {
        "Normal": "Continue with regular monitoring. Maintain healthy hydration levels and follow prescribed medication regimen.",
        "Mildly Reduced": "Monitor kidney function regularly. Consider dietary modifications to reduce sodium intake.",
        "Moderately Reduced": "Consult with a nephrologist. Implement stricter dietary controls and monitor blood pressure closely.",
        "Severely Reduced": "Immediate consultation with a nephrologist required. Prepare for potential dialysis planning.",
        "Kidney Failure": "Emergency consultation with a nephrologist. Dialysis or transplant evaluation needed immediately."
    }
    return recommendations.get(kidney_status, "Consult with a healthcare professional for personalized advice.")

def get_secondary_recommendations(kidney_status):
    base_recommendations = [
        "Maintain blood pressure below 130/80 mmHg",
        "Follow a low-phosphorus diet",
        "Stay adequately hydrated",
        "Avoid NSAIDs (ibuprofen, naproxen)",
        "Exercise regularly as tolerated"
    ]
    
    if kidney_status in ["Moderately Reduced", "Severely Reduced", "Kidney Failure"]:
        base_recommendations.extend([
            "Limit protein intake as advised by dietitian",
            "Monitor potassium levels",
            "Take prescribed phosphate binders with meals"
        ])
    
    if kidney_status == "Kidney Failure":
        base_recommendations.extend([
            "Prepare for renal replacement therapy",
            "Consider vascular access placement",
            "Review medications with pharmacist"
        ])
    
    return base_recommendations

def get_next_test_schedule(kidney_status):
    schedules = {
        "Normal": "12 months",
        "Mildly Reduced": "6 months",
        "Moderately Reduced": "3 months",
        "Severely Reduced": "1 month",
        "Kidney Failure": "Immediate specialist consultation"
    }
    return schedules.get(kidney_status, "3 months")

# Endpoint to retrain the model (for demonstration)
@app.route('/retrain', methods=['POST'])
def retrain_model():
    try:
        create_demo_model()
        return jsonify({
            "success": True,
            "message": "Model retrained successfully"
        })
    except Exception as e:
        return jsonify({
            "error": f"Retraining failed: {str(e)}"
        }), 500

if __name__ == '__main__':
    # Load or create the model when the app starts
    load_or_create_model()
    
    # Run the Flask app
    app.run(host='0.0.0.0', port=5000, debug=True)
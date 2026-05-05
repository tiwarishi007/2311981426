const mongoose = require('mongoose');
const {db} = require('./env');

const connectDB = async ()=>{
    try{
        await mongoose.connect(db);
        console.log('MongoDB connected successfully');
    }
    catch(err){
        console.error('MongoDB connection failed', err);
        process.exit(1);
    }
}

module.exports = connectDB;